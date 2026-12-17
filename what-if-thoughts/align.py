"""Find each scene's start time in the narration by aligning the script to the word-timed transcript."""
import json, re, difflib, subprocess
scenes = json.load(open("astra_long.json"))["scenes"]
parts = json.load(open("audio/long_parts.json"))
words = json.load(open("audio/long_words.json"))
norm = lambda w: re.sub(r"[^a-z0-9]", "", w.lower().replace("’", "'"))
def probe(f): return float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f]))
timeline, offset, report = [], 0.0, []
for k, p in enumerate(parts, 1):
    tw = [w for w in words[str(k)] if norm(w["w"])]
    tn = [norm(w["w"]) for w in tw]
    sw, owner = [], []
    for i in range(p["first"], p["last"] + 1):
        for w in scenes[i]["narration"].split():
            if norm(w): sw.append(norm(w)); owner.append(i)
    sm = difflib.SequenceMatcher(None, sw, tn, autojunk=False)
    s2t = {}
    for a, b, n in sm.get_matching_blocks():
        for j in range(n): s2t[a + j] = b + j
    matched = len(s2t) / len(sw)
    report.append(f"part {k}: script words {len(sw)}, heard {len(tn)}, matched {matched:.0%}")
    starts = {}
    for idx, sc in enumerate(owner):
        if sc not in starts and idx in s2t: starts[sc] = tw[s2t[idx]]["s"]
    ends = {}
    for idx, sc in enumerate(owner):
        if idx in s2t: ends[sc] = tw[s2t[idx]]["e"]
    # missing scenes = lines the voice skipped
    for i in range(p["first"], p["last"] + 1):
        cnt = sum(1 for idx, sc in enumerate(owner) if sc == i and idx in s2t)
        tot = sum(1 for sc in owner if sc == i)
        if cnt / tot < 0.6: report.append(f"  scene {i+1}: only {cnt}/{tot} words heard")
    dur = probe(f"audio/{p['file']}")
    order = list(range(p["first"], p["last"] + 1))
    for n, i in enumerate(order):
        st = 0.0 if n == 0 else (ends[order[n-1]] + starts[i]) / 2   # cut in the middle of the pause
        timeline.append(offset + st)
    offset += dur
timeline.append(offset)
json.dump({"starts": timeline}, open("audio/long_timeline.json", "w"))
print("\n".join(report))
d = [timeline[i+1] - timeline[i] for i in range(len(scenes))]
print("total", round(offset, 1), "s; scene lengths:", [round(x, 1) for x in d])
