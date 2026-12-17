"""Assemble the full-length episode from astra_long.json.

Narration is recorded in parts (audio/long_part_N.mp3), each covering a run of scenes with a pause
between scenes. Cuts land in the middle of each pause; parts are joined back to back.
Scene art: long_images/scene_NNN.png (or the reused short-episode image named in "reuse").
"""
import json, os, re, subprocess

ROOT = os.path.dirname(os.path.abspath(__file__))
BUILD = f"{ROOT}/build_long"
OUT = f"{ROOT}/output/what_if_you_could_hear_everyones_thoughts_FULL.mp4"
FPS, W, H, TAIL = 30, 1920, 1080, 1.5
os.makedirs(BUILD, exist_ok=True)
script = json.load(open(f"{ROOT}/astra_long.json"))
scenes = script["scenes"]
parts = json.load(open(f"{ROOT}/audio/long_parts.json"))  # [{"file":..., "first":0, "last":k}, ...] scene indexes inclusive


def probe(f):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]))


def pauses(f):
    log = subprocess.run(["ffmpeg", "-hide_banner", "-i", f, "-af", "silencedetect=noise=-40dB:d=0.8", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    gaps = []
    for s, e in zip(re.findall(r"silence_start: ([\d.]+)", log), re.findall(r"silence_end: ([\d.]+)", log)):
        s, e = float(s), float(e)
        if gaps and s - gaps[-1][1] < 0.05: gaps[-1][1] = e
        else: gaps.append([s, e])
    return [g for g in gaps if g[0] > 0.3 and g[1] < probe(f) - 0.3]  # ignore lead-in / trailing silence


# Global scene boundaries
bounds, offset = [0.0], 0.0
for p in parts:
    f = f"{ROOT}/audio/{p['file']}"
    n = p["last"] - p["first"] + 1
    gaps = pauses(f)
    if len(gaps) != n - 1:
        # keep the n-1 longest pauses (scene breaks are 1.2s; pauses inside a line are shorter)
        gaps = sorted(sorted(gaps, key=lambda g: g[1] - g[0])[-(n - 1):]) if n > 1 else []
    assert len(gaps) == n - 1, f"{p['file']}: {len(gaps)} pauses for {n} scenes"
    bounds += [offset + (s + e) / 2 for s, e in gaps]
    offset += probe(f)
    bounds.append(offset)
bounds[-1] += TAIL
assert len(bounds) == len(scenes) + 1, (len(bounds), len(scenes))

# Joined narration track
with open(f"{BUILD}/audio_list.txt", "w") as fh:
    fh.writelines(f"file '{ROOT}/audio/{p['file']}'\n" for p in parts)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", f"{BUILD}/audio_list.txt",
                "-c:a", "pcm_s16le", "-ar", "48000", f"{BUILD}/narration.wav"], check=True)
total = probe(f"{BUILD}/narration.wav")

MOVES = [("1.0+0.10*T", "0.5", "0.5"), ("1.10-0.10*T", "0.5", "0.5"), ("1.08", "0.35+0.30*T", "0.5"),
         ("1.0+0.10*T", "0.5", "0.42"), ("1.08", "0.65-0.30*T", "0.5")]
clips = []
for i, sc in enumerate(scenes):
    img = f"{ROOT}/astra_images/{sc['reuse']}" if sc.get("reuse") else f"{ROOT}/long_images/scene_{i + 1:03d}.png"
    frames = round((bounds[i + 1] - bounds[i]) * FPS)
    clip = f"{BUILD}/clip_{i + 1:03d}.mp4"
    if not os.path.exists(clip):
        z, fx, fy = (m.replace("T", f"(on/{max(frames - 1, 1)})") for m in MOVES[i % len(MOVES)])
        vf = (f"scale=3840:2160:force_original_aspect_ratio=increase,crop=3840:2160,"
              f"zoompan=z='{z}':x='(iw-iw/zoom)*{fx}':y='(ih-ih/zoom)*{fy}':d={frames}:s={W}x{H}:fps={FPS},format=yuv420p")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-i", img, "-vf", vf, "-frames:v", str(frames),
                        "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-r", str(FPS), clip], check=True)
    clips.append(clip)
    print(f"scene {i + 1:3d}: {bounds[i]:7.2f}s -> {bounds[i + 1]:7.2f}s", flush=True)

json.dump({"bounds": bounds}, open(f"{BUILD}/timing.json", "w"))
with open(f"{BUILD}/list.txt", "w") as fh:
    fh.writelines(f"file '{c}'\n" for c in clips)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", f"{BUILD}/list.txt",
                "-i", f"{BUILD}/narration.wav",
                "-filter_complex", f"[1:a]apad,atrim=0:{total + TAIL},loudnorm=I=-14:TP=-1.5:LRA=11[a]",
                "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                "-movflags", "+faststart", OUT], check=True)
print("wrote", OUT)
