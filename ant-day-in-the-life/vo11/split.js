// Cuts each ElevenLabs chapter take (chNN.mp3) into its 5 shot lines -> shot_NN.wav, plus shots.json
// with each line's duration and estimated word times (for captions).
//   node vo11/split.js
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const SR = 48000;
const dir = __dirname;
const script = require('../script.json');
const cuts = require('./cuts.json');

const decode = (f) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 2 ** 31 });
  if (r.status) throw new Error(String(r.stderr));
  return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length));
};
const rmsAt = (x, i, w) => { let s = 0; for (let k = i; k < i + w && k < x.length; k++) s += x[k] * x[k]; return Math.sqrt(s / w); };
// move a cut to the quietest 20 ms window within ±r seconds
const refine = (x, t, r = 0.3) => {
  const w = Math.round(0.02 * SR); let best = t, bv = Infinity;
  for (let s = t - r; s <= t + r; s += 0.005) { const v = rmsAt(x, Math.max(0, Math.round(s * SR)), w); if (v < bv) { bv = v; best = s; } }
  return best;
};
// trim silence at both ends (keep 60 ms of air)
const trim = (seg) => {
  const w = Math.round(0.01 * SR), th = 0.004;
  let a = 0; while (a < seg.length - w && rmsAt(seg, a, w) < th) a += w;
  let b = seg.length - w; while (b > a && rmsAt(seg, b, w) < th) b -= w;
  a = Math.max(0, a - Math.round(0.06 * SR)); b = Math.min(seg.length, b + w + Math.round(0.06 * SR));
  return seg.subarray(a, b);
};
const writeWav = (file, x) => {
  const buf = Buffer.alloc(44 + x.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + x.length * 2, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, buf);
};
// word times: spread over the line by syllable weight, with extra weight after punctuation (pauses)
const syl = (w) => Math.max(1, (w.toLowerCase().replace(/[^a-z]/g, '').match(/[aeiouy]+/g) || []).length);
const wordTimes = (text, dur) => {
  const ws = text.split(/\s+/).filter(Boolean);
  const wt = ws.map((w) => syl(w) + (/[.!?]$/.test(w) ? 2 : /[,;:]$/.test(w) ? 1 : 0));
  const tot = wt.reduce((a, b) => a + b, 0); let t = 0.06; const span = dur - 0.12;
  return ws.map((w, i) => { const len = (wt[i] / tot) * span; const o = { w, t: +t.toFixed(3), end: +(t + len * 0.9).toFixed(3) }; t += len; return o; });
};

const out = []; let n = 0;
script.chapters.forEach((c, ci) => {
  const x = decode(path.join(dir, `ch${String(ci + 1).padStart(2, '0')}.mp3`));
  const len = x.length / SR;
  const cs = cuts[String(ci + 1)].map((t) => refine(x, t));
  const bounds = [0, ...cs, len];
  c.shots.forEach((s, si) => {
    const seg = trim(x.subarray(Math.round(bounds[si] * SR), Math.round(bounds[si + 1] * SR)));
    const file = `shot_${String(n).padStart(2, '0')}.wav`;
    writeWav(path.join(dir, file), seg);
    const dur = seg.length / SR;
    out.push({ i: n, file, dur: +dur.toFixed(3), text: s.narration, words: wordTimes(s.narration, dur) });
    n++;
  });
  console.log(`ch${ci + 1}: cuts ${cs.map((t) => t.toFixed(2)).join(' ')}  lines ${out.slice(-5).map((o) => o.dur.toFixed(1)).join(' ')}`);
});
fs.writeFileSync(path.join(dir, 'shots.json'), JSON.stringify(out));
console.log(`${out.length} lines, ${out.reduce((a, o) => a + o.dur, 0).toFixed(1)}s of narration`);
