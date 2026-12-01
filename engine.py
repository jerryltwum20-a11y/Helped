"""TikTok Shop content engine: data/products.csv -> scheduled, ready-to-post carousels.

AI is used only where judgment is needed (one Claude call per product to write the
hook, caption and image prompts, plus the image model). Everything else is plain
Python, and every step is cached on disk, so re-runs cost nothing.

    python engine.py --count 3
"""
import argparse
import base64
import csv
import json
import re
import shutil
import subprocess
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


class Plan(BaseModel):
    hook: str  # short text burned onto slide 1
    caption: str
    hashtags: list[str]
    slides: list[str]  # one image prompt per slide
    video: str  # one 12-second video prompt, including the spoken line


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
            "- video: one prompt for a 12-second vertical UGC-style TikTok ad. The first frame is the "
            "seller's product photo; from there a relatable person picks up and uses the product, handheld "
            "phone camera, natural sound, and says one casual line in quotes (max 20 words, no claims "
            "the product can't back up). No on-screen text."
        )}],
    )
    if resp.stop_reason == "refusal" or resp.parsed_output is None:
        raise RuntimeError(f"Claude declined or returned no plan for {product['name']}")
    cached.write_text(resp.parsed_output.model_dump_json(indent=2))
    return resp.parsed_output


def render(prompt, reference, dest):
    if dest.exists():
        return
    from openai import OpenAI

    client = OpenAI()
    if reference:  # keep the real product's look by editing from the seller's photo
        prompt = "Show the exact product from the reference image, unchanged. " + prompt
    kw = dict(model="gpt-image-1", prompt=prompt, size="1024x1536")
    if reference:
        with open(reference, "rb") as f:
            result = client.images.edit(image=[f], **kw)
    else:
        result = client.images.generate(**kw)
    dest.write_bytes(base64.b64decode(result.data[0].b64_json))


def make_video(p, reference, folder):
    """Sora clip (cached) + hook text for the first 4 seconds -> folder/video.mp4."""
    clip = folder / "raw" / "clip.mp4"
    if not clip.exists():
        from openai import OpenAI

        client = OpenAI()
        kw = dict(model="sora-2", prompt=p.video, seconds="12", size="720x1280")
        if reference:  # first frame = the real product; must match the video size exactly
            ref = folder / "raw" / "first_frame.png"
            fit(Image.open(reference).convert("RGB")).resize((720, 1280)).save(ref)
            kw["input_reference"] = ref
        video = client.videos.create_and_poll(**kw)
        if video.status != "completed":
            raise RuntimeError(f"video failed for {folder.name}: {getattr(video, 'error', None)}")
        client.videos.download_content(video.id).write_to_file(clip)
    hook = folder / "raw" / "hook.png"
    overlay(Image.new("RGBA", (W, H), (0, 0, 0, 0)), p.hook).save(hook)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(clip), "-i", str(hook),
                    "-filter_complex", f"[0]scale={W}:{H}[v];[v][1]overlay=enable='lt(t,4)'",
                    "-c:a", "copy", str(folder / "video.mp4")], check=True)


def fit(img):
    """Center-crop and scale to exactly 1080x1920."""
    scale = max(W / img.width, H / img.height)
    img = img.resize((round(img.width * scale), round(img.height * scale)))
    left, top = (img.width - W) // 2, (img.height - H) // 2
    return img.crop((left, top, left + W, top + H))


def overlay(img, text):
    """TikTok-style white text with black outline, upper third."""
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=64)
    lines = textwrap.wrap(text, width=24)
    y = H // 6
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
        make_video(p, reference, folder)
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
    ap.add_argument("--no-video", action="store_true", help="photos only (Sora costs ~$1.20 per video)")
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
