import json, subprocess, os, glob, shutil, sys
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(f"{ROOT}/astra_output.json"))
jobs = {}
for i, s in enumerate(d["scenes"], 1):
    p = s["image_prompt"]
    if i == 5:
        p = p.replace("The main kid points at him with a big smile.", "The main kid gives him a proud thumbs-up from his seat.")
    jobs[f"scene_{i:02d}"] = p
jobs["thumbnail_art"] = ("YouTube thumbnail artwork, 16:9. " + d["thumbnail"]["concept"] +
    " IMPORTANT: do NOT render any words or letters anywhere; instead leave the top 18% of the frame as a plain empty dark navy band so text can be added later. "
    "Extremely punchy thumbnail composition, big readable faces, strong neon glow, high contrast, same glossy black round-head cartoon style as the style reference.")
def run(name):
    out = f"{ROOT}/astra_images/{name}.png"
    if os.path.exists(out): return name, "exists"
    wd = f"/tmp/claude-0/s/371707829113/scratchpad/gen/{name}"; os.makedirs(wd, exist_ok=True)
    shutil.copy(f"{ROOT}/images/00_character_sheet.png", f"{wd}/char.png")
    shutil.copy(f"{ROOT}/astra_images/style_ref.png", f"{wd}/style_ref.png")
    prompt = ("Use your image generation tool to create exactly ONE 16:9 landscape illustration. Attached: char.png is the main kid's character sheet (match his design exactly: curly antenna tuft, red Y varsity jacket, cyan glow); "
              "style_ref.png shows the exact art style, rendering, lighting and character look to match. Do not resize, crop or letterbox the result. "
              f"After generating, copy the generated PNG file unchanged to {wd}/out.png.\n\nImage to create:\n{jobs[name]}")
    r = subprocess.run(["codex","exec","--skip-git-repo-check","-m","gpt-6.3-astra","--sandbox","workspace-write","-c",'approval_policy="never"',
                        "-i","char.png,style_ref.png","-"], input=prompt, text=True, cwd=wd, capture_output=True, timeout=1200)
    open(f"{wd}/run.log","w").write(r.stdout + r.stderr)
    if os.path.exists(f"{wd}/out.png"):
        shutil.copy(f"{wd}/out.png", out); return name, "ok"
    return name, "FAILED"
names = sys.argv[1:] or list(jobs)
with ThreadPoolExecutor(4) as ex:
    for n, st in ex.map(run, names): print(n, st, flush=True)
