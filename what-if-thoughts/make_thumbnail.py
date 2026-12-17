"""Thumbnail: Astra's art + the two-tone caption on a navy band (white word, yellow word), like the reference."""
import json, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.abspath(__file__))
import sys
FULL = "--full" in sys.argv
d = json.load(open(f"{ROOT}/{'astra_long.json' if FULL else 'astra_output.json'}"))["thumbnail"]
W, H, BAND = 1280, 720, 130
art = Image.open(f"{ROOT}/astra_images/{'thumbnail_art_full.png' if FULL else 'thumbnail_art.png'}").convert("RGB")
s = max(W / art.width, H / art.height)
art = art.resize((round(art.width * s), round(art.height * s)), Image.LANCZOS)
art = art.crop(((art.width - W) // 2, (art.height - H) // 2, (art.width - W) // 2 + W, (art.height - H) // 2 + H))
img = art.copy()
draw = ImageDraw.Draw(img)
draw.rectangle([0, 0, W, BAND], fill=(10, 25, 70))

font = ImageFont.truetype("/usr/share/fonts/opentype/inter/InterDisplay-Black.otf", 108)
words = [(d["text_white"].lower(), (255, 255, 255)), (d["text_yellow"].lower(), (255, 236, 0))]
gap = 34
widths = [draw.textlength(w, font=font) for w, _ in words]
x = (W - (sum(widths) + gap)) / 2
y = BAND / 2
for (w, col), wd in zip(words, widths):
    # soft drop shadow, then thick black outline, then fill
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).text((x + 5, y + 7), w, font=font, fill=(0, 0, 0, 200), anchor="lm")
    img.paste(sh.filter(ImageFilter.GaussianBlur(4)), (0, 0), sh.filter(ImageFilter.GaussianBlur(4)))
    draw = ImageDraw.Draw(img)
    draw.text((x, y), w, font=font, fill=col, anchor="lm", stroke_width=9, stroke_fill=(0, 0, 0))
    x += wd + gap
os.makedirs(f"{ROOT}/output", exist_ok=True)
name = "thumbnail_FULL" if FULL else "thumbnail"
img.save(f"{ROOT}/output/{name}.jpg", quality=95)
img.save(f"{ROOT}/output/{name}.png")
print(f"wrote output/{name}.jpg")
