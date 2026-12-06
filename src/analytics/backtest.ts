import { sma, rsi } from "../market/indicators.ts";
import type { Bar } from "../adapters/history.ts";

export interface Costs { feeBps: number; slippageBps: number }
export interface Trade { entryT: number; exitT: number; entryPx: number; exitPx: number; ret: number; bars: number }
export interface Result {
  trades: Trade[]; equity: number[]; /** equity per bar, starts at 1 */
  netReturn: number; maxDrawdown: number; exposure: number; profitFactor: number | null; expectancy: number | null; winRate: number | null; nTrades: number;
}
/** Strategy: target position (0 | 1) for bar i using ONLY bars[0..i] (closed). */
export type Strategy = (bars: Bar[], i: number) => 0 | 1;

/**
 * Event-driven, long-only, unlevered. Signal computed at close of bar i is executed at the OPEN of bar i+1
 * (no same-bar fills, no future OHLC). Each side pays slippage (adverse) + taker fee. Open position is marked to close
 * and force-closed at the final bar's close (costed) so results are realised.
 */
export function backtest(bars: Bar[], strat: Strategy, c: Costs): Result {
  const slip = c.slippageBps / 1e4, fee = c.feeBps / 1e4;
  let eq = 1, pos: 0 | 1 = 0, entryPx = 0, base = 1, eqBefore = 1, entryT = 0, entryI = 0, held = 0;
  const equity: number[] = [1], trades: Trade[] = [];
  const close = (t: number, px: number, i: number) => {
    eq = base * (px / entryPx) * (1 - fee); pos = 0;
    trades.push({ entryT, exitT: t, entryPx, exitPx: px, ret: eq / eqBefore - 1, bars: i - entryI });
  };
  for (let i = 0; i < bars.length - 1; i++) {
    const want = strat(bars, i), next = bars[i + 1]!;
    if (want === 1 && pos === 0) { entryPx = next.o * (1 + slip); eqBefore = eq; base = eq * (1 - fee); entryT = next.t; entryI = i + 1; pos = 1; }
    else if (want === 0 && pos === 1) close(next.t, next.o * (1 - slip), i + 1);
    if (pos === 1) held++;
    equity.push(pos === 1 ? base * (next.c / entryPx) : eq);
  }
  if (pos === 1) { const last = bars[bars.length - 1]!; close(last.t, last.c * (1 - slip), bars.length - 1); equity[equity.length - 1] = eq; }
  return summarize(equity, trades, held, bars.length - 1);
}
function summarize(equity: number[], trades: Trade[], held: number, n: number): Result {
  let peak = 1, mdd = 0; for (const e of equity) { peak = Math.max(peak, e); mdd = Math.min(mdd, e / peak - 1); }
  const w = trades.filter(t => t.ret > 0), l = trades.filter(t => t.ret <= 0);
  const gw = w.reduce((a, t) => a + t.ret, 0), gl = -l.reduce((a, t) => a + t.ret, 0);
  return { trades, equity, netReturn: equity[equity.length - 1]! - 1, maxDrawdown: mdd, exposure: n ? held / n : 0,
    profitFactor: gl > 0 ? gw / gl : null, expectancy: trades.length ? trades.reduce((a, t) => a + t.ret, 0) / trades.length : null,
    winRate: trades.length ? w.length / trades.length : null, nTrades: trades.length };
}
export const buyHold = (bars: Bar[], c: Costs): Result => backtest(bars, (_, i) => (i >= 0 ? 1 : 0), c);

export const smaCross = (f: number, s: number): Strategy => (bars, i) => {
  if (i < s) return 0; const cl = bars.slice(0, i + 1).map(b => b.c); const a = sma(cl, f)[i]!, b = sma(cl, s)[i]!; return a > b ? 1 : 0;
};
export const rsiRevert = (n: number, lo: number, hi: number): Strategy => {
  let state: 0 | 1 = 0; // stateful across sequential calls only; reset when i==0
  return (bars, i) => { if (i === 0) state = 0; if (i < n + 1) return 0; const r = rsi(bars.slice(0, i + 1).map(b => b.c), n)[i]!; if (r < lo) state = 1; else if (r > hi) state = 0; return state; };
};
