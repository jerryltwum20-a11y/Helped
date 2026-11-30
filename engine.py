"""TikTok Shop content engine: products.csv -> ready-to-post photo carousels.

AI is used only where judgment is needed (one Claude call per product to write the
hook, caption and image prompts, plus the image model). Everything else is plain
Python, and every step is cached on disk, so re-runs cost nothing.

    python engine.py products.csv --top 3
"""
import argparse
import base64
import csv
import json
import re
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from pydantic import BaseModel

W, H = 1080, 1920  # TikTok 9:16
OUT = Path("out")


class Plan(BaseModel):
    hook: str  # short text burned onto slide 1
    caption: str
    hashtags: list[str]
    slides: list[str]  # one image prompt per slide


def rank(rows, top):
    """Best earners first: weekly units sold x price x commission rate."""
    def score(r):
        return float(r["units_sold"]) * float(r["price"]) * float(r["commission_rate"])
    return sorted(rows, key=score, reverse=True)[:top]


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
            "natural light, no text in the image."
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
    kw = dict(model="gpt-image-1", prompt=prompt, size="1024x1536")
    if reference:  # keep the real product's look by editing from its photo
        with open(reference, "rb") as f:
            result = client.images.edit(image=[f], **kw)
    else:
        result = client.images.generate(**kw)
    dest.write_bytes(base64.b64decode(result.data[0].b64_json))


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


def build(product):
    folder = OUT / slug(product["name"])
    raw = folder / "raw"
    raw.mkdir(parents=True, exist_ok=True)
    p = plan(product, folder)
    for i, prompt in enumerate(p.slides, 1):
        src = raw / f"{i}.png"
        render(prompt, product.get("image") or None, src)
        slide = fit(Image.open(src).convert("RGB"))
        if i == 1:
            slide = overlay(slide, p.hook)
        slide.save(folder / f"slide_{i}.jpg", quality=92)
    tags = " ".join("#" + t.lstrip("#") for t in p.hashtags)
    (folder / "caption.txt").write_text(f"{p.caption}\n\n{tags}\n")
    (folder / "checklist.txt").write_text(
        "Before posting in TikTok Studio:\n"
        "[ ] Turn ON 'AI-generated content' (More options) - required for realistic AI images\n"
        f"[ ] Attach the product from your Shop showcase: {product.get('product_url', '')}\n"
        "[ ] Post as a photo carousel, not a video\n"
    )
    print(f"ready: {folder}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--top", type=int, default=3)
    args = ap.parse_args()
    with open(args.csv, newline="") as f:
        for product in rank(list(csv.DictReader(f)), args.top):
            build(product)


if __name__ == "__main__":
    main()
