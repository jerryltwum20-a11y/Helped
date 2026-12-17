"""Astra (via Codex) draws every non-reused scene of astra_long.json -> long_images/scene_NNN.png"""
import json, subprocess, os, shutil, sys
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.dirname(os.path.abspath(__file__))
scenes = json.load(open(f"{ROOT}/astra_long.json"))["scenes"]
os.makedirs(f"{ROOT}/long_images", exist_ok=True)
def run(i):
    sc = scenes[i]
    out = f"{ROOT}/long_images/scene_{i+1:03d}.png"
    if sc.get("reuse") or os.path.exists(out): return i+1, "skip"
    wd = f"/tmp/claude-0/s/371707829113/scratchpad/genlong/{i+1:03d}"; os.makedirs(wd, exist_ok=True)
    shutil.copy(f"{ROOT}/images/00_character_sheet.png", f"{wd}/char.png")
    shutil.copy(f"{ROOT}/astra_images/style_ref.png", f"{wd}/style_ref.png")
    prompt = ("Use your image generation tool to create exactly ONE 16:9 landscape illustration. Attached: char.png is the main kid's character sheet "
              "(match his design exactly: single curly antenna tuft, red varsity jacket with white sleeves and white letter Y, jeans, white sneakers, cyan glow); "
              "style_ref.png shows the exact art style, rendering, lighting and character look to match. Do not resize, crop or letterbox. "
              f"After generating, copy the generated PNG file unchanged to {wd}/out.png.\n\nImage to create:\n{sc['image_prompt']}")
    r = subprocess.run(["codex","exec","--skip-git-repo-check","-m","gpt-6.3-astra","--sandbox","workspace-write","-c",'approval_policy="never"',
                        "-i","char.png,style_ref.png","-"], input=prompt, text=True, cwd=wd, capture_output=True, timeout=1500)
    open(f"{wd}/run.log","w").write(r.stdout + r.stderr)
    if os.path.exists(f"{wd}/out.png"):
        shutil.copy(f"{wd}/out.png", out); return i+1, "ok"
    lim = "usage limit" in (r.stdout + r.stderr)
    return i+1, "LIMIT" if lim else "FAILED"
with ThreadPoolExecutor(4) as ex:
    for n, st in ex.map(run, range(len(scenes))): print(n, st, flush=True)
