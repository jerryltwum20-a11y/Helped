import type { Bar } from "../adapters/history.ts";
import type { DirStrategy } from "./vwap.ts";
import type { Costs } from "./backtest.ts";

export interface TradeLS { side: 1 | -1; t0: number; t1: number; ret: number; equityRet: number }
export interface ResultLS { trades: TradeLS[]; t: number[]; equity: number[]; netReturn: number; maxDrawdown: number; profitFactor: number | null; expectancy: number | null; winRate: number | null; nTrades: number }
/**
 * Long/short, unlevered notional = alloc * equity at entry. Signal at close of bar i -> fill at open of bar i+1 (adverse slippage + fee per side).
 * Open positions are marked to close each bar. Funding/borrow NOT modelled (holds are intraday; flagged as an assumption).
 */
export function backtestLS(bars: Bar[], strat: DirStrategy, c: Costs, alloc: number): ResultLS {
  const slip = c.slippageBps / 1e4, fee = c.feeBps / 1e4;
  let eq = 1, pos: -1 | 0 | 1 = 0, ePx = 0, base = 1, eqBefore = 1, t0 = 0;
  const trades: TradeLS[] = [], equity = [1], ts = [bars[0]!.t];
  const exit = (t: number, px: number) => {
    const r = pos === 1 ? px / ePx - 1 : (ePx - px) / ePx; // price return of the position (slippage already in px)
    eq = eqBefore * (1 + alloc * r - 2 * alloc * fee);       // fee on notional, both sides
    trades.push({ side: pos as 1 | -1, t0, t1: t, ret: r - 2 * fee, equityRet: eq / eqBefore - 1 }); pos = 0;
  };
  for (let i = 0; i < bars.length - 1; i++) {
    const want = strat(bars, i), nx = bars[i + 1]!;
    if (pos !== 0 && want !== pos) exit(nx.t, pos === 1 ? nx.o * (1 - slip) : nx.o * (1 + slip));
    if (pos === 0 && want !== 0) { pos = want; ePx = want === 1 ? nx.o * (1 + slip) : nx.o * (1 - slip); eqBefore = eq; t0 = nx.t; }
    const mtm = pos === 0 ? eq : eqBefore * (1 + alloc * (pos === 1 ? nx.c / ePx - 1 : (ePx - nx.c) / ePx) - alloc * fee);
    equity.push(mtm); ts.push(nx.t);
  }
  if (pos !== 0) { const l = bars[bars.length - 1]!; exit(l.t, pos === 1 ? l.c * (1 - slip) : l.c * (1 + slip)); equity[equity.length - 1] = eq; }
  let peak = 1, mdd = 0; for (const e of equity) { peak = Math.max(peak, e); mdd = Math.min(mdd, e / peak - 1); }
  const w = trades.filter(t => t.equityRet > 0), l = trades.filter(t => t.equityRet <= 0);
  const gw = w.reduce((a, t) => a + t.equityRet, 0), gl = -l.reduce((a, t) => a + t.equityRet, 0);
  return { trades, t: ts, equity, netReturn: equity.at(-1)! - 1, maxDrawdown: mdd, profitFactor: gl > 0 ? gw / gl : null,
    expectancy: trades.length ? trades.reduce((a, t) => a + t.equityRet, 0) / trades.length : null, winRate: trades.length ? w.length / trades.length : null, nTrades: trades.length };
}

export interface PropRules { targetPct: number; dailyLossPct: number; maxDdPct: number; days: number }
/** Rolling prop-challenge simulation over an equity curve. Daily loss vs equity at UTC day start; max DD static vs initial balance. */
export function propSim(t: number[], equity: number[], r: PropRules, stepDays = 2) {
  const DAY = 864e5, out = { windows: 0, pass: 0, bust: 0, timeout: 0, bustReasons: { daily: 0, maxdd: 0 } };
  for (let s = t[0]!; s + r.days * DAY <= t.at(-1)!; s += stepDays * DAY) {
    const idx = t.map((x, i) => (x >= s && x < s + r.days * DAY ? i : -1)).filter(i => i >= 0); if (idx.length < 10) continue;
    const e0 = equity[idx[0]!]!; let dayStart = e0, curDay = Math.floor(t[idx[0]!]! / DAY), res: "pass" | "bust" | "timeout" = "timeout";
    for (const i of idx) {
      const e = equity[i]! / e0, d = Math.floor(t[i]! / DAY); if (d !== curDay) { curDay = d; dayStart = equity[i]! / e0; }
      if (e - 1 <= -r.maxDdPct) { res = "bust"; out.bustReasons.maxdd++; break; }
      if (e / dayStart - 1 <= -r.dailyLossPct) { res = "bust"; out.bustReasons.daily++; break; }
      if (e - 1 >= r.targetPct) { res = "pass"; break; }
    }
    out.windows++; out[res]++;
  }
  return out;
}
