"""Assemble the animated full-length episode.

Timing comes from audio/long_timeline.json (scene start times on the joined narration, from align.py).
Each scene uses its Kling clip (clips/scene_NNN.mp4, or the file named in clip_jobs.json), else its Blender
cut-out animation (blender/clips/scene_NNN.mp4), fitted to the
scene length: trimmed if long; if short, slowed by up to 20% and then held on its last frame. A gentle
push-in runs over the whole shot so a hold never looks frozen. A scene with no clip yet falls back to a
Ken Burns move on its still.

Usage: python3 render_anim.py [--upto N]   (N = last scene to include, for previews)
"""
import json, os, subprocess, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
BUILD = f"{ROOT}/build_anim"
FPS, W, H = 30, 1920, 1080
MAX_SLOW = 1.2
os.makedirs(BUILD, exist_ok=True)

upto = int(sys.argv[sys.argv.index("--upto") + 1]) if "--upto" in sys.argv else None
plan = json.load(open(f"{ROOT}/clip_plan.json"))
jobs = json.load(open(f"{ROOT}/clip_jobs.json"))
starts = json.load(open(f"{ROOT}/audio/long_timeline.json"))["starts"]  # len = scenes + 1
parts = json.load(open(f"{ROOT}/audio/long_parts.json"))
n = upto or len(plan)
OUT = f"{ROOT}/output/what_if_you_could_hear_everyones_thoughts_FULL.mp4" if n == len(plan) \
    else f"{ROOT}/output/preview_scenes_1-{n}.mp4"


def probe(f):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]))


def clip_for(s):
    f = jobs.get(str(s), {}).get("file") or f"clips/scene_{s:03d}.mp4"
    for f in (f"{ROOT}/{f}", f"{ROOT}/blender/clips/scene_{s:03d}.mp4"):
        if os.path.exists(f):
            return f
    return None


segs = []
for s in range(1, n + 1):
    dur = starts[s] - starts[s - 1]
    frames = round(dur * FPS)
    out = f"{BUILD}/seg_{s:03d}.mp4"
    src = clip_for(s)
    key = f"{src}|{frames}"
    stamp = out + ".key"
    if not (os.path.exists(out) and os.path.exists(stamp) and open(stamp).read() == key):
        push = f"scale=w='{W}*(1+0.05*t/{dur:.3f})':h=-2:eval=frame,crop={W}:{H}"
        if src:
            cd = probe(src)
            slow = min(MAX_SLOW, max(1.0, dur / cd))
            vf = (f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1,"
                  f"setpts={slow:.4f}*PTS,fps={FPS},tpad=stop_mode=clone:stop_duration={dur + 1:.3f},"
                  f"trim=end_frame={frames},setpts=PTS-STARTPTS,{push},format=yuv420p")
            cmd = ["ffmpeg", "-y", "-v", "error", "-i", src, "-an", "-vf", vf]
        else:
            img = f"{ROOT}/{plan[s - 1]['img']}"
            vf = (f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1,fps={FPS},"
                  f"trim=end_frame={frames},{push},format=yuv420p")
            cmd = ["ffmpeg", "-y", "-v", "error", "-loop", "1", "-framerate", str(FPS), "-i", img, "-vf", vf]
        subprocess.run(cmd + ["-frames:v", str(frames), "-c:v", "libx264", "-preset", "medium", "-crf", "18",
                              "-r", str(FPS), out], check=True)
        open(stamp, "w").write(key)
    segs.append(out)
    print(f"scene {s:3d} {'clip ' if src else 'STILL'} {starts[s - 1]:7.2f}s -> {starts[s]:7.2f}s", flush=True)

# Joined narration
with open(f"{BUILD}/audio_list.txt", "w") as fh:
    fh.writelines(f"file '{ROOT}/audio/{p['file']}'\n" for p in parts)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", f"{BUILD}/audio_list.txt",
                "-c:a", "pcm_s16le", "-ar", "48000", f"{BUILD}/narration.wav"], check=True)

total = starts[n]
with open(f"{BUILD}/list.txt", "w") as fh:
    fh.writelines(f"file '{c}'\n" for c in segs)
os.makedirs(f"{ROOT}/output", exist_ok=True)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", f"{BUILD}/list.txt",
                "-i", f"{BUILD}/narration.wav",
                "-filter_complex", f"[1:a]apad,atrim=0:{total:.3f},afade=t=out:st={total - 0.6:.3f}:d=0.6,"
                                   f"loudnorm=I=-14:TP=-1.5:LRA=11[a]",
                "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                "-movflags", "+faststart", OUT], check=True)
print("wrote", OUT, round(probe(OUT), 2), "s")
