import type { Bar } from "../adapters/history.ts";
import type { Strategy } from "./backtest.ts";

const DAY = 864e5;
export interface VwapState { vwap: number; sd: number; n: number; sessionStart: number }
/** Session-anchored VWAP (session = UTC calendar day), typical price (h+l+c)/3, volume-weighted sd. Uses bars[0..i] only. NaN-safe: null if no volume. */
export function sessionVwap(bars: Bar[], i: number): VwapState | null {
  const day = Math.floor(bars[i]!.t / DAY); let s = i;
  while (s > 0 && Math.floor(bars[s - 1]!.t / DAY) === day) s--;
  let pv = 0, pv2 = 0, vv = 0;
  for (let j = s; j <= i; j++) { const b = bars[j]!, tp = (b.h + b.l + b.c) / 3; pv += tp * b.v; pv2 += tp * tp * b.v; vv += b.v; }
  if (vv <= 0) return null;
  const vwap = pv / vv; return { vwap, sd: Math.sqrt(Math.max(pv2 / vv - vwap * vwap, 0)), n: i - s + 1, sessionStart: s };
}
const sessionEnd = (bars: Bar[], i: number) => i + 1 < bars.length && Math.floor(bars[i + 1]!.t / DAY) !== Math.floor(bars[i]!.t / DAY);

export interface VwapParams { k: number; minBars: number; stopPct: number }
/**
 * Setup A "reversion": long when close <= VWAP - k*sd AND close > previous close (stabilising, not a falling knife).
 *   exit: close >= VWAP (target) | close <= entry*(1-stop) | end of UTC session (intraday, no overnight carry).
 * Setup B "pullback": trend filter = close above VWAP on >=70% of session bars so far; entry when bar low <= VWAP + 0.25*sd
 *   (touched value) and close > VWAP and close > open (reclaim). exit: close < VWAP - 0.5*sd | stop | session end.
 * Signals computed at bar close; the backtester fills at next open.
 */
export function vwapStrategy(kind: "reversion" | "pullback", p: VwapParams): Strategy {
  let pos: 0 | 1 = 0, entry = 0;
  return (bars, i) => {
    if (i === 0) { pos = 0; entry = 0; }
    const b = bars[i]!, v = sessionVwap(bars, i);
    if (!v || v.n < p.minBars || v.sd === 0) { pos = 0; return 0; }
    if (pos === 1) {
      const stop = b.c <= entry * (1 - p.stopPct), end = sessionEnd(bars, i);
      const tgt = kind === "reversion" ? b.c >= v.vwap : b.c < v.vwap - 0.5 * v.sd;
      if (stop || end || tgt) pos = 0;
      return pos;
    }
    if (sessionEnd(bars, i)) return 0; // never open into the session boundary
    if (kind === "reversion") { if (b.c <= v.vwap - p.k * v.sd && b.c > bars[i - 1]!.c) { pos = 1; entry = b.c; } }
    else {
      let above = 0; for (let j = v.sessionStart; j <= i; j++) if (bars[j]!.c > sessionVwap(bars, j)!.vwap) above++;
      if (above / v.n >= 0.7 && b.l <= v.vwap + 0.25 * v.sd && b.c > v.vwap && b.c > b.o) { pos = 1; entry = b.c; }
    }
    return pos;
  };
}

export interface EntrySignal {
  strategy: string; params: VwapParams; asOf: number; expiresAt: number; status: "ENTRY" | "NO_ENTRY" | "UNAVAILABLE";
  entryRef?: number; stop?: number; target?: number; vwap?: number; sd?: number; reason: string; validated: boolean;
}
/** Evaluate the latest CLOSED bar. `validated` must come from out-of-sample evidence; unvalidated signals are labelled and not paper-eligible. */
export function currentEntry(bars: Bar[], kind: "reversion" | "pullback", p: VwapParams, tfMs: number, validated: boolean): EntrySignal {
  const i = bars.length - 1, name = `vwap-${kind}`, base = { strategy: name, params: p, validated };
  const v = i > 0 ? sessionVwap(bars, i) : null;
  if (!v || v.n < p.minBars || v.sd === 0) return { ...base, asOf: bars[i]?.t ?? 0, expiresAt: 0, status: "UNAVAILABLE", reason: "insufficient session data (fail closed)" };
  // entry fires iff the strategy goes flat->long on this bar: replay the last session only
  const strat = vwapStrategy(kind, p); const from = Math.max(0, v.sessionStart - 1);
  const slice = bars.slice(from); let prev = 0, now = 0;
  slice.forEach((_, k) => { prev = now; now = strat(slice, k); });
  const fired = prev === 0 && now === 1, b = bars[i]!;
  const asOf = b.t + tfMs;
  if (!fired) return { ...base, asOf, expiresAt: 0, status: "NO_ENTRY", vwap: v.vwap, sd: v.sd, reason: `no setup: close ${b.c} vs VWAP ${v.vwap.toFixed(2)} (sd ${v.sd.toFixed(2)})` };
  return { ...base, asOf, expiresAt: asOf + 2 * tfMs, status: "ENTRY", entryRef: b.c, stop: b.c * (1 - p.stopPct), target: kind === "reversion" ? v.vwap : undefined, vwap: v.vwap, sd: v.sd,
    reason: `${kind} setup met at close ${b.c}; invalidated below stop; expires after 2 bars; fill would be next open` };
}

/** Long/short variants (mirror logic). Returns -1 short, 0 flat, 1 long. Same causality + session rules. */
export type DirStrategy = (bars: Bar[], i: number) => -1 | 0 | 1;
export function vwapStrategyLS(kind: "reversion" | "pullback", p: VwapParams): DirStrategy {
  let pos: -1 | 0 | 1 = 0, entry = 0;
  return (bars, i) => {
    if (i === 0) { pos = 0; entry = 0; }
    const b = bars[i]!, v = sessionVwap(bars, i);
    if (!v || v.n < p.minBars || v.sd === 0) { pos = 0; return 0; }
    const end = sessionEnd(bars, i);
    if (pos !== 0) {
      const stop = pos === 1 ? b.c <= entry * (1 - p.stopPct) : b.c >= entry * (1 + p.stopPct);
      const tgt = kind === "reversion" ? (pos === 1 ? b.c >= v.vwap : b.c <= v.vwap) : (pos === 1 ? b.c < v.vwap - 0.5 * v.sd : b.c > v.vwap + 0.5 * v.sd);
      if (stop || end || tgt) pos = 0;
      return pos;
    }
    if (end) return 0;
    let above = 0; if (kind === "pullback") for (let j = v.sessionStart; j <= i; j++) if (bars[j]!.c > sessionVwap(bars, j)!.vwap) above++;
    if (kind === "reversion") {
      if (b.c <= v.vwap - p.k * v.sd && b.c > bars[i - 1]!.c) { pos = 1; entry = b.c; }
      else if (b.c >= v.vwap + p.k * v.sd && b.c < bars[i - 1]!.c) { pos = -1; entry = b.c; }
    } else {
      if (above / v.n >= 0.7 && b.l <= v.vwap + 0.25 * v.sd && b.c > v.vwap && b.c > b.o) { pos = 1; entry = b.c; }
      else if (above / v.n <= 0.3 && b.h >= v.vwap - 0.25 * v.sd && b.c < v.vwap && b.c < b.o) { pos = -1; entry = b.c; }
    }
    return pos;
  };
}
