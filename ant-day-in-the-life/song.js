// THE SONG — lo-fi bed for the calm parts, orchestral drums in danger, the narrator on top.
//   PIPER_MODEL=../.voices/en_US-ryan-high.onnx node song.js
const path = require('path');
const { SR, Bus, reverb } = require('./engine/audio/dsp');
const I = require('./engine/audio/instruments');
const MIX = require('./engine/audio/mix');
const Genre = require('./engine/audio/genres');
const Voice = require('./engine/audio/voice');
const sc = require('./score');
const { T, BAR, DURATION, clock, TL, moodAt } = sc;

const N = Math.ceil(DURATION * SR);
const bus = () => new Bus(N);
const drums = bus(), bass = bus(), pad = bus(), keys = bus(), fx = bus(), verb = bus();

// split the film into runs of bars with the same mood, and play the matching genre over each run
const lastBar = Math.floor((TL.end) / BAR);
const runs = [];
for (let b = 1; b <= lastBar; b++) {
  const mood = moodAt(T(b) + 0.01);
  const g = mood === 'danger' ? 'orchestral' : 'lofi';
  if (runs.length && runs[runs.length - 1].g === g) runs[runs.length - 1].to = b + 1;
  else runs.push({ g, from: b, to: b + 1 });
}
let kicks = [];
for (const r of runs) {
  const out = Genre.play(r.g, { clock, from: r.from, to: r.to, chordAt: sc.chordAt, buses: { drums, bass, pad, keys }, gain: r.g === 'orchestral' ? 0.8 : 0.9, fill: [r.to - 1] });
  kicks = kicks.concat(out.kicks || []);
}

// soft pads under everything (the glue), louder and slower in tender scenes
for (const c of sc.chords) {
  if (c.t0 > TL.end + 4) break;
  const tender = moodAt(c.t0 + 0.01) === 'tender';
  for (const n of c.notes) { const { L, R } = I.padNote(n, c.t1 - c.t0, { cutoff: tender ? 1400 : 900, attack: 0.6, release: 1.2 }); pad.addStereo(L, R, c.t0, tender ? 0.07 : 0.045); }
}

// intro + ending: a music-box motif
const MB = ['C5', 'E5', 'G5', 'A5', 'G5', 'E5', 'F5', 'E5'];
MB.forEach((n, i) => { const b = I.musicBox(sc.m(n)); keys.addMono(b, 0.4 + i * 0.32, 0.22); verb.addMono(b, 0.4 + i * 0.32, 0.2); });
MB.slice().reverse().forEach((n, i) => { const b = I.musicBox(sc.m(n)); keys.addMono(b, TL.end + 0.5 + i * 0.4, 0.22); verb.addMono(b, TL.end + 0.5 + i * 0.4, 0.25); });

// a paper "fwip" on each chapter card
for (const s of TL.shots) if (s.card) fx.addMono(I.paperFwip(0.9, s.ci + 3), s.t0, 0.3);

// narrator
// narrator: the ElevenLabs lines from vo11/ placed at each shot's cue; voice.json feeds the captions
const fs = require('fs');
const E11 = path.join(__dirname, 'vo11', 'shots.json');
let vo;
if (fs.existsSync(E11)) {
  const lines = JSON.parse(fs.readFileSync(E11, 'utf8'));
  const vbus = bus();
  const meta = TL.shots.map((s, i) => {
    const l = lines[i];
    const b = MIX.loadAudio(path.join(__dirname, 'vo11', l.file)); // short bus, placed at the cue
    const off = Math.round(s.vo * SR);
    for (let k = 0; k < b.n && off + k < vbus.n; k++) { vbus.L[off + k] += b.L[k]; vbus.R[off + k] += b.R[k]; }
    return { t: s.vo, end: +(s.vo + l.dur).toFixed(3), text: l.text, who: 'narrator', words: l.words.map((w) => ({ w: w.w, t: +(s.vo + w.t).toFixed(3), end: +(s.vo + w.end).toFixed(3) })) };
  });
  fs.writeFileSync(path.join(__dirname, 'out', 'voice.json'), JSON.stringify({ engine: 'elevenlabs', lines: meta }));
  vo = { bus: vbus, engine: 'elevenlabs (Brian)' };
} else vo = Voice.speak(TL.shots.map((s) => ({ at: s.vo, text: s.narration, who: 'narrator' })), { length: DURATION });

MIX.duck([drums, bass, pad, keys], vo.bus, { depth: 0.55 });
const stems = { drums, bass, pad, keys, fx, verb: reverb(verb, { room: 0.8, damp: 0.4 }), voice: vo.bus };
const GAIN = { drums: 0.55, bass: 0.6, pad: 1.6, keys: 0.8, fx: 0.7, verb: 1, voice: 1.1 };
const out = path.join(__dirname, 'out');
const mix = MIX.mixdown(stems, GAIN, { stemDir: process.env.STEMS ? out : null });
MIX.highpass(mix, 25);
MIX.fadeOut(mix, DURATION - 2.5, DURATION);
const M = MIX.master(mix, 0.8, undefined, { lufs: -14 });
MIX.writeWav(path.join(out, 'music.wav'), mix);
console.log(`wrote out/music.wav (${DURATION.toFixed(1)}s, ${M.lufs !== undefined ? M.lufs.toFixed(1) + ' LUFS' : ''}), voice: ${vo.engine}`);
