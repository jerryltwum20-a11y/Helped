import type { Bar } from "../adapters/history.ts";
import type { DirStrategy } from "./vwap.ts";
import { ema } from "../market/indicators.ts";

/** Donchian breakout, long/short. Entry: close beyond the prior N-bar extreme (excludes current bar). Exit: close beyond prior N/2-bar opposite extreme. Causal. */
export function donchian(n: number): DirStrategy {
  let pos: -1 | 0 | 1 = 0; const m = Math.max(2, Math.floor(n / 2));
  return (bars, i) => {
    if (i === 0) pos = 0; if (i < n) return 0;
    const c = bars[i]!.c; let hh = -Infinity, ll = Infinity, xh = -Infinity, xl = Infinity;
    for (let j = i - n; j < i; j++) { hh = Math.max(hh, bars[j]!.h); ll = Math.min(ll, bars[j]!.l); }
    for (let j = i - m; j < i; j++) { xh = Math.max(xh, bars[j]!.h); xl = Math.min(xl, bars[j]!.l); }
    if (pos === 1 && c < xl) pos = 0; else if (pos === -1 && c > xh) pos = 0;
    if (pos === 0) { if (c > hh) pos = 1; else if (c < ll) pos = -1; }
    return pos;
  };
}
/** EMA cross trend: long when fast>slow, short when fast<slow. Uses closes[0..i] only. */
export function emaTrend(fast: number, slow: number): DirStrategy {
  return (bars, i) => { if (i < slow) return 0; const cl = bars.slice(0, i + 1).map(b => b.c); const f = ema(cl, fast)[i]!, s = ema(cl, slow)[i]!; return f > s ? 1 : f < s ? -1 : 0; };
}
/** Aggregate 1h bars into UTC-aligned bars of `hours`; drops incomplete trailing/leading groups. */
export function resample(b: Bar[], hours: number): Bar[] {
  const ms = hours * 36e5, g = new Map<number, Bar[]>();
  for (const x of b) { const k = Math.floor(x.t / ms) * ms; (g.get(k) ?? g.set(k, []).get(k)!).push(x); }
  return [...g.entries()].sort((a, b) => a[0] - b[0]).filter(([, v]) => v.length === hours).map(([t, v]) => ({ t, o: v[0]!.o, h: Math.max(...v.map(x => x.h)), l: Math.min(...v.map(x => x.l)), c: v.at(-1)!.c, v: v.reduce((a, x) => a + x.v, 0) }));
}
