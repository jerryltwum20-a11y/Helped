"""Assemble the episode: Astra's scene art + narration -> 1080p MP4 with Ken Burns camera moves.

Scene cuts land in the middle of each pause in the narration (found with ffmpeg silencedetect),
so every picture appears exactly when its line starts.
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
AUDIO = f"{ROOT}/audio/narration.mp3"
IMG = f"{ROOT}/astra_images"
BUILD = f"{ROOT}/build"
OUT = f"{ROOT}/output/what_if_you_could_hear_everyones_thoughts.mp4"
FPS, W, H, TAIL = 30, 1920, 1080, 1.5
os.makedirs(BUILD, exist_ok=True); os.makedirs(os.path.dirname(OUT), exist_ok=True)

n_scenes = len(json.load(open(f"{ROOT}/astra_output.json"))["scenes"])
dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", AUDIO]))
log = subprocess.run(["ffmpeg", "-hide_banner", "-i", AUDIO, "-af", "silencedetect=noise=-40dB:d=0.8", "-f", "null", "-"],
                     capture_output=True, text=True).stderr
starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
gaps = []
for s, e in zip(starts, ends):  # merge silences that touch (one pause reported twice)
    if gaps and s - gaps[-1][1] < 0.05: gaps[-1][1] = e
    else: gaps.append([s, e])
cuts = [(s + e) / 2 for s, e in gaps]
assert len(cuts) == n_scenes - 1, f"found {len(cuts)} pauses for {n_scenes} scenes"
bounds = [0.0] + cuts + [dur + TAIL]

# Alternate camera moves so consecutive shots never feel the same.
MOVES = [
    ("1.0+0.10*t", "0.5", "0.5"),          # push in, centre
    ("1.10-0.10*t", "0.5", "0.5"),         # pull out
    ("1.08", "0.35+0.30*t", "0.5"),        # pan left -> right
    ("1.0+0.10*t", "0.5", "0.42"),         # push in, slightly high
    ("1.08", "0.65-0.30*t", "0.5"),        # pan right -> left
]
parts = []
for i in range(n_scenes):
    frames = round((bounds[i + 1] - bounds[i]) * FPS)
    img = f"{IMG}/scene_{i + 1:02d}.png"
    z, fx, fy = MOVES[i % len(MOVES)]
    t = f"(on/{max(frames - 1, 1)})"
    z, fx, fy = (m.replace("t", t) for m in (z, fx, fy))
    # Big canvas first so the zoom is smooth, then crop a moving window.
    vf = (f"scale=3840:2160:force_original_aspect_ratio=increase,crop=3840:2160,"
          f"zoompan=z='{z}':x='(iw-iw/zoom)*{fx}':y='(ih-ih/zoom)*{fy}':d={frames}:s={W}x{H}:fps={FPS},"
          f"format=yuv420p")
    part = f"{BUILD}/part_{i + 1:02d}.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-i", img, "-vf", vf, "-frames:v", str(frames),
                    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", str(FPS), part], check=True)
    parts.append(part); print(f"scene {i + 1:2d}: {bounds[i]:6.2f}s -> {bounds[i + 1]:6.2f}s", flush=True)

with open(f"{BUILD}/list.txt", "w") as f:
    f.writelines(f"file '{p}'\n" for p in parts)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", f"{BUILD}/list.txt", "-i", AUDIO,
                "-filter_complex", f"[1:a]apad,atrim=0:{dur + TAIL},loudnorm=I=-14:TP=-1.5:LRA=11[a]",
                "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                "-movflags", "+faststart", OUT], check=True)
print("wrote", OUT)
