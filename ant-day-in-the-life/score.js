// THE SCORE — single source of truth for music AND picture, built from timeline.data.js
// (which timeline.js generates from the ChatGPT-written, Claude-directed script.json).
(function () {
  const node = typeof require !== 'undefined';
  const U = node ? require('./engine/util') : globalThis.U;
  const MU = node ? require('./engine/music') : globalThis.MUSIC;
  const TL = node ? require('./timeline.data') : globalThis.TIMELINE;
  const { m, makeClock, makeChords } = MU;

  const FPS = 30;
  const FORMAT = U.pickFormat('16:9');
  const [W, H] = U.formatSize(FORMAT);
  const SAFE = U.safeArea(W, H);
  const WIDE = W / H > 1.2;
  const BPM = 84;
  const clock = makeClock({ bpm: BPM, offset: 0 });
  const { T, BEAT, BAR } = clock;
  const DURATION = TL.duration;
  const BARS = Math.ceil(DURATION / BAR) + 1;

  // mood per scene: danger scenes get minor, tense harmony; home scenes warm 7ths
  const MOOD = { spider: 'danger', rain: 'danger', bridge: 'brave', night: 'tender', feeding: 'tender', queen: 'tender' };
  const moodAt = (t) => { const s = TL.shots.find((x) => t >= x.t0 && t < x.t1); return s ? MOOD[s.scene] || 'day' : 'day'; };

  const PROG = {
    day: ['Fmaj7', 'Em7', 'Dm7', 'Cmaj7'],
    tender: ['Fmaj7', 'Cmaj7', 'Am7', 'Gsus'],
    danger: ['Dm', 'Bb', 'Dm', 'A'],
    brave: ['F', 'C', 'Dm', 'Bb'],
  };
  const TABLE = {
    Fmaj7: { notes: ['A3', 'C4', 'E4', 'F4'], bass: 'F2' }, Em7: { notes: ['G3', 'B3', 'D4', 'E4'], bass: 'E2' },
    Dm7: { notes: ['F3', 'A3', 'C4', 'D4'], bass: 'D2' }, Cmaj7: { notes: ['G3', 'B3', 'C4', 'E4'], bass: 'C2' },
    Am7: { notes: ['G3', 'C4', 'E4', 'A4'], bass: 'A1' }, Gsus: { notes: ['G3', 'C4', 'D4', 'F4'], bass: 'G1' },
    Dm: { notes: ['A3', 'D4', 'F4'], bass: 'D2' }, Bb: { notes: ['Bb3', 'D4', 'F4'], bass: 'Bb1' },
    A: { notes: ['A3', 'C#4', 'E4'], bass: 'A1' }, F: { notes: ['A3', 'C4', 'F4'], bass: 'F2' },
    C: { notes: ['G3', 'C4', 'E4'], bass: 'C2' },
  };
  const rows = [];
  for (let b = 0; b < BARS; b++) { const p = PROG[moodAt(T(b))]; rows.push([b, 0, 4, p[b % 4]]); }
  const { chords, chordAt } = makeChords(clock, TABLE, rows);

  // sections for levels.js: one per chapter
  const S = { intro: [0, TL.intro] };
  TL.shots.filter((s) => s.card).forEach((s) => { const last = TL.shots.filter((x) => x.ci === s.ci).pop(); S['ch' + (s.ci + 1)] = [s.t0, last.t1]; });
  S.outro = [TL.end, DURATION];

  const ev = { title: 0.4, end: TL.end };
  const markers = { title: { t: 0.4, sync: 'v' } };
  TL.shots.filter((s) => s.card).forEach((s) => { markers['ch' + (s.ci + 1)] = { t: s.t0, sync: 'a' }; });

  const SCORE = { FPS, FORMAT, W, H, SAFE, WIDE, DURATION, clock, T, BEAT, BAR, S, m, chords, chordAt, ev, markers, TL, moodAt, STYLE: 'paper' };
  if (node) module.exports = SCORE; else globalThis.SCORE = SCORE;
})();
