"""TikTok Shop content engine: data/products.csv -> scheduled, ready-to-post carousels.

AI is used only where judgment is needed: one Claude call per product writes the
hook, caption, photo prompts and voiceover. Photos and video use free open-source
models (FLUX Kontext + LTX-Video on Hugging Face, Pollinations as a fallback, Piper
for the voice). Everything else is plain Python, cached on disk, so re-runs cost nothing.

    python engine.py --count 3
"""
import argparse
import csv
import json
import re
import shutil
import subprocess
import sys
import time as clock
import urllib.parse
import urllib.request
from datetime import datetime, time, timedelta
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from pydantic import BaseModel

W, H = 1080, 1920  # TikTok 9:16
OUT = Path("out")        # work cache per product (plan, raw images)
QUEUE = Path("queue")    # finished posts, folder name = scheduled time
POSTED = Path("posted")  # move a queue folder here once it is live
SLOTS = (12, 18, 21)     # posting hours, local time
VOICE = Path("voices/en_US-lessac-medium.onnx")  # Piper voice, downloaded on first use


class Plan(BaseModel):
    hook: str  # short text burned onto slide 1
    caption: str
    hashtags: list[str]
    slides: list[str]  # one image prompt per slide
    voiceover: str  # spoken script for the video, 25-40 words


def rank(rows, top):
    """Best earners first: weekly units sold x price x commission rate."""
    def score(r):
        return float(r["units_sold"]) * float(r["price"]) * float(r["commission_rate"])
    return sorted(rows, key=score, reverse=True)[:top]


def next_slots(taken, now, n):
    """The next n posting times after now that are not already taken."""
    found, day = [], now.date()
    while len(found) < n:
        found += [t for h in SLOTS if (t := datetime.combine(day, time(h))) > now and t not in taken]
        day += timedelta(days=1)
    return found[:n]


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:50]


def plan(product, folder):
    cached = folder / "plan.json"
    if cached.exists():
        return Plan.model_validate_json(cached.read_text())
    import anthropic

    resp = anthropic.Anthropic().beta.messages.parse(
        model="claude-opus-5-5",
        max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",  # on a refusal, the API retries on a fallback model in the same call
        output_format=Plan,
        messages=[{"role": "user", "content": (
            "You write TikTok Shop affiliate photo carousels that sell.\n"
            f"Product: {json.dumps(product)}\n\n"
            "Return:\n"
            "- hook: a relatable, scroll-stopping line (max 12 words) for slide 1, "
            "written like a real person, not an ad.\n"
            "- caption: 1-2 short sentences. No false claims, no prices.\n"
            "- hashtags: 3-5, without '#'.\n"
            "- slides: 4 photo prompts for a realistic, phone-camera lifestyle shot of a "
            "person using/wearing this exact product, each a different scene. Vertical framing, "
            "natural light, no text in the image.\n"
            "- voiceover: a casual first-person script read over the video, 25-40 words, like a "
            "friend recommending it. No claims the product can't back up."
        )}],
    )
    if resp.stop_reason == "refusal" or resp.parsed_output is None:
        raise RuntimeError(f"Claude declined or returned no plan for {product['name']}")
    cached.write_text(resp.parsed_output.model_dump_json(indent=2))
    return resp.parsed_output


def hf(space, *args, **kw):
    """Call a free Hugging Face Space; returns the local path of its first output."""
    from gradio_client import Client

    out = Client(space, verbose=False).predict(*args, **kw)[0]
    return out.get("path") or out.get("video") if isinstance(out, dict) else out


def render(prompt, reference, dest):
    """Photo for one slide: FLUX Kontext from the seller's photo, else Pollinations from text."""
    if dest.exists():
        return
    if reference:
        try:
            from gradio_client import handle_file

            out = hf("black-forest-labs/FLUX.1-Kontext-Dev", handle_file(str(reference)),
                     "Keep the exact product from this photo unchanged. " + prompt, api_name="/infer")
            Image.open(out).convert("RGB").save(dest)
            return
        except Exception as e:
            print(f"  FLUX Kontext unavailable ({str(e)[:80]}), using Pollinations")
    url = ("https://image.pollinations.ai/prompt/" + urllib.parse.quote(prompt)
           + "?width=1080&height=1920&model=flux&nologo=true")
    for _ in range(12):  # free tier: one image per 45 seconds per IP, and busy at peak times
        try:
            urllib.request.urlretrieve(url, dest)
            return
        except urllib.error.HTTPError as e:
            if e.code not in (402, 429, 503):
                raise
            clock.sleep(46)
    raise RuntimeError("Pollinations kept rate-limiting; run again later")


def animate(image, prompt, dest):
    """5-second AI clip from a photo with LTX-Video; None if the free GPU quota is used up."""
    if dest.exists():
        return dest
    try:
        from gradio_client import handle_file

        out = hf("Lightricks/ltx-video-distilled", prompt=prompt + ", subtle natural motion, handheld phone camera",
                 input_image_filepath=handle_file(str(image)), height_ui=896, width_ui=512,
                 mode="image-to-video", duration_ui=5, api_name="/image_to_video")
        shutil.copy(out, dest)
        return dest
    except Exception as e:
        print(f"  LTX-Video unavailable ({str(e)[:80]}), using zoom animation")
        return None


def ff(*args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *map(str, args)], check=True)


def make_video(p, folder):
    """AI clip (or slow zoom) per slide, a caption on each, Piper voiceover, hook on top."""
    raw = folder / "raw"
    if not VOICE.exists():
        subprocess.run([sys.executable, "-m", "piper.download_voices", "--download-dir", VOICE.parent, VOICE.stem],
                       check=True)
    voice = raw / "voice.wav"
    subprocess.run([sys.executable, "-m", "piper", "-m", VOICE, "-f", voice], input=p.voiceover.encode(), check=True)
    talk = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                 voice], capture_output=True, text=True, check=True).stdout)
    n = len(p.slides)
    sec = max(4.0, (talk + 1) / n)
    words = p.voiceover.split()
    norm = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1"
    segs = []
    for i, prompt in enumerate(p.slides, 1):
        cap = raw / f"cap_{i}.png"  # this slide's share of the voiceover as on-screen captions
        overlay(Image.new("RGBA", (W, H), (0, 0, 0, 0)),
                " ".join(words[(i - 1) * len(words) // n:i * len(words) // n]), y=H * 2 // 3).save(cap)
        seg = raw / f"seg_{i}.mp4"
        clip = animate(raw / f"{i}.png", prompt, raw / f"ltx_{i}.mp4")
        if clip:
            ff("-i", clip, "-i", cap, "-filter_complex", f"[0]{norm},fps=25,tpad=stop_mode=clone:stop_duration={sec}"
               f"[v];[v][1]overlay", "-t", sec, "-an", "-pix_fmt", "yuv420p", seg)
        else:
            ff("-loop", "1", "-i", raw / f"{i}.png", "-i", cap, "-filter_complex",
               f"[0]{norm},zoompan=z='min(1+0.0008*on,1.15)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s={W}x{H}:fps=25"
               f"[v];[v][1]overlay", "-t", sec, "-an", "-pix_fmt", "yuv420p", seg)
        segs.append(seg)
    (raw / "segs.txt").write_text("".join(f"file '{s.name}'\n" for s in segs))
    hook = raw / "hook.png"
    overlay(Image.new("RGBA", (W, H), (0, 0, 0, 0)), p.hook).save(hook)
    ff("-f", "concat", "-safe", "0", "-i", raw / "segs.txt", "-i", hook, "-i", voice, "-filter_complex",
       "[0][1]overlay=enable='lt(t,4)'[v];[2:a]apad[a]", "-map", "[v]", "-map", "[a]", "-t", sec * n,
       "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", folder / "video.mp4")


def fit(img):
    """Center-crop and scale to exactly 1080x1920."""
    scale = max(W / img.width, H / img.height)
    img = img.resize((round(img.width * scale), round(img.height * scale)))
    left, top = (img.width - W) // 2, (img.height - H) // 2
    return img.crop((left, top, left + W, top + H))


def overlay(img, text, y=H // 6):
    """TikTok-style white text with black outline, upper third by default."""
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=64)
    lines = textwrap.wrap(text, width=24)
    for line in lines:
        w = draw.textlength(line, font=font)
        draw.text(((W - w) / 2, y), line, font=font, fill="white", stroke_width=6, stroke_fill="black")
        y += 84
    return img


def build(product, video=True):
    folder = OUT / slug(product["name"])
    raw = folder / "raw"
    raw.mkdir(parents=True, exist_ok=True)
    p = plan(product, folder)
    reference = product.get("image") or None
    if reference and reference.startswith("http"):  # seller's listing photo
        local = raw / "product.jpg"
        if not local.exists():
            urllib.request.urlretrieve(reference, local)
        reference = local
    for i, prompt in enumerate(p.slides, 1):
        src = raw / f"{i}.png"
        render(prompt, reference, src)
        slide = fit(Image.open(src).convert("RGB"))
        if i == 1:
            slide = overlay(slide, p.hook)
        slide.save(folder / f"slide_{i}.jpg", quality=92)
    if video and not (folder / "video.mp4").exists():
        make_video(p, folder)
    tags = " ".join("#" + t.lstrip("#") for t in p.hashtags)
    (folder / "caption.txt").write_text(f"{p.caption}\n\n{tags}\n")
    (folder / "checklist.txt").write_text(
        "Before posting in TikTok Studio:\n"
        "[ ] Turn ON 'AI-generated content' (More options) - required for realistic AI images\n"
        f"[ ] Attach the product from your Shop showcase: {product.get('product_url', '')}\n"
        "[ ] Post video.mp4 as a video, and/or the slides as a separate photo carousel\n"
    )
    return folder


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv", nargs="?", default="data/products.csv")
    ap.add_argument("--count", type=int, default=3, help="new posts to queue this run")
    ap.add_argument("--no-video", action="store_true", help="photos only, no video")
    args = ap.parse_args()
    QUEUE.mkdir(exist_ok=True)
    POSTED.mkdir(exist_ok=True)
    existing = list(QUEUE.iterdir()) + list(POSTED.iterdir())
    done = {d.name.split("_", 2)[2] for d in existing}
    taken = {datetime.strptime(d.name[:15], "%Y-%m-%d_%H%M") for d in existing}
    with open(args.csv, newline="") as f:
        fresh = [r for r in rank(list(csv.DictReader(f)), 10**6) if slug(r["name"]) not in done]
    for product, at in zip(fresh[:args.count], next_slots(taken, datetime.now(), args.count)):
        dest = QUEUE / f"{at:%Y-%m-%d_%H%M}_{slug(product['name'])}"
        shutil.copytree(build(product, not args.no_video), dest, ignore=shutil.ignore_patterns("raw", "plan.json"))
        print(f"queued for {at:%a %d %b %H:%M}: {dest}")


if __name__ == "__main__":
    main()
