"""Split a scene drawing into layers for Blender cut-out animation.

For scene N writes blender/layers/scene_NNN/:
  bg.png            the drawing with characters/bubbles painted out (inpainted)
  char_K.png        RGBA cut-out of each character, full-frame size (alpha = soft mask)
  bubble_K.png      RGBA cut-out of each glowing thought bubble
  layers.json       bounding boxes (x0,y0,x1,y1 in pixels) + kind for each layer
Characters come from an anime segmentation model (rembg isnet-anime); thought bubbles from their
cyan neon outline (filled).  Usage: python3 prep_layers.py 19 20 21 ...   (or "all")
"""
import json, os, sys
import cv2
import numpy as np
from PIL import Image
from rembg import new_session, remove
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
plan = json.load(open(f"{ROOT}/clip_plan.json"))
session = new_session("isnet-anime")


def fill(m):
    return ndimage.binary_fill_holes(m)


def prep(s):
    out = f"{ROOT}/blender/layers/scene_{s:03d}"
    os.makedirs(out, exist_ok=True)
    img = Image.open(f"{ROOT}/{plan[s - 1]['img']}").convert("RGB")
    rgb = np.array(img)
    H, W = rgb.shape[:2]
    area = H * W
    soft = np.array(remove(img, session=session, only_mask=True)).astype(np.float32) / 255

    # characters: threshold, close gaps, fill holes, split into components
    b = soft > 0.4
    b = cv2.morphologyEx(b.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8)) > 0
    b = fill(b)
    lab, n = ndimage.label(b)
    chars = [lab == i for i in range(1, n + 1) if (lab == i).sum() > 0.015 * area]

    # thought bubbles: cyan neon rings, filled, that are not a character's own rim glow
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    cyan = (hsv[..., 0] > 78) & (hsv[..., 0] < 102) & (hsv[..., 1] > 90) & (hsv[..., 2] > 170)
    cyan = cv2.morphologyEx(cyan.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)) > 0
    allchar = np.any(chars, axis=0) if chars else np.zeros_like(b)
    blab, bn = ndimage.label(fill(cyan))
    bubbles = []
    for i in range(1, bn + 1):
        m = blab == i
        if m.sum() < 0.006 * area or m.sum() > 0.25 * area:
            continue
        if (m & allchar).sum() > 0.35 * m.sum():
            continue
        bubbles.append(cv2.dilate(m.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)  # keep the glow

    layers, union = [], np.zeros((H, W), bool)
    for kind, masks in (("char", chars), ("bubble", bubbles)):
        for k, m in enumerate(masks):
            if kind == "char":
                alpha = np.where(m, np.clip(soft * 1.6, 0, 1), 0)
                alpha = np.maximum(alpha, cv2.erode(m.astype(np.uint8), np.ones((9, 9), np.uint8)))
            else:
                alpha = cv2.GaussianBlur(m.astype(np.float32), (7, 7), 0)
            alpha = cv2.GaussianBlur(alpha.astype(np.float32), (3, 3), 0)
            rgba = np.dstack([rgb, (alpha * 255).astype(np.uint8)])
            name = f"{kind}_{k}.png"
            Image.fromarray(rgba).save(f"{out}/{name}")
            ys, xs = np.nonzero(alpha > 0.05)
            layers.append({"file": name, "kind": kind, "box": [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]})
            union |= alpha > 0.02

    hole = cv2.dilate(union.astype(np.uint8) * 255, np.ones((25, 25), np.uint8))
    bg = cv2.inpaint(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), hole, 9, cv2.INPAINT_TELEA)
    cv2.imwrite(f"{out}/bg.png", bg)
    json.dump({"size": [W, H], "layers": layers}, open(f"{out}/layers.json", "w"), indent=1)
    print(f"scene {s}: {len(chars)} characters, {len(bubbles)} bubbles", flush=True)


if __name__ == "__main__":
    args = sys.argv[1:]
    scenes = range(1, len(plan) + 1) if args == ["all"] else [int(a) for a in args]
    for s in scenes:
        if os.path.exists(f"{ROOT}/{plan[s - 1]['img']}"):
            prep(s)
        else:
            print(f"scene {s}: no image yet", flush=True)
