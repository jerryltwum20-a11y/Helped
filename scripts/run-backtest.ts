import { writeFileSync } from "node:fs";
import { coinbaseBars, krakenBars, closedOnly, type Bar } from "../src/adapters/history.ts";
import { backtest, buyHold, smaCross, rsiRevert, type Costs, type Result } from "../src/analytics/backtest.ts";

const COSTS: Costs = { feeBps: 10, slippageBps: 5 }; // ASSUMPTION: per-side taker fee + slippage; not account-specific
const ASSETS = [{ sym: "BTC", cb: "BTC-USD", kr: "XBTUSD" }, { sym: "ETH", cb: "ETH-USD", kr: "ETHUSD" }, { sym: "SOL", cb: "SOL-USD", kr: "SOLUSD" }];
const GRID: [string, (p: number[]) => any, number[][]][] = [
  ["smaCross", p => smaCross(p[0]!, p[1]!), [[5, 20], [10, 30], [10, 50], [20, 50], [20, 100]]],
  ["rsiRevert", p => rsiRevert(p[0]!, p[1]!, p[2]!), [[14, 30, 55], [14, 25, 50], [7, 30, 60], [14, 35, 65]]],
];
const slim = (r: Result) => ({ netReturn: r.netReturn, maxDrawdown: r.maxDrawdown, nTrades: r.nTrades, exposure: r.exposure, profitFactor: r.profitFactor, expectancy: r.expectancy, winRate: r.winRate });

const out: any = { generatedAt: new Date().toISOString(), tf: "1h", costs: COSTS, assumptions: "long-only, unlevered, signal at close -> fill next open, fee+slippage per side, forced close at end. Research hypotheses only.", assets: {} };
for (const a of ASSETS) {
  const now = Date.now();
  const cb = closedOnly(await coinbaseBars(a.cb, "1h", 2000), 36e5, now);
  let kr: Bar[] = []; let krErr: string | null = null;
  try { kr = closedOnly(await krakenBars(a.kr, "1h"), 36e5, now); } catch (e) { krErr = String(e); }
  // cross-venue data integrity: compare closes on identical bar timestamps (different venues/quote conventions)
  const km = new Map(kr.map(b => [b.t, b])); const diffs: number[] = [];
  for (const b of cb) { const k = km.get(b.t); if (k) diffs.push(Math.abs(b.c - k.c) / b.c * 1e4); }
  diffs.sort((x, y) => x - y);
  const gaps = cb.slice(1).filter((b, i) => b.t - cb[i]!.t !== 36e5).length;
  const split = Math.floor(cb.length * 0.6); const train = cb.slice(0, split), test = cb.slice(split);
  const strategies: any[] = [];
  for (const [name, mk, grid] of GRID) {
    const scored = grid.map(p => ({ p, r: backtest(train, mk(p), COSTS) })).sort((x, y) => y.r.netReturn - x.r.netReturn);
    const best = scored[0]!; const hold = backtest(test, mk(best.p), COSTS);
    strategies.push({ name, gridSize: grid.length, chosenParams: best.p, train: slim(best.r), holdout: slim(hold),
      holdoutEquity: hold.equity.filter((_, i) => i % 6 === 0), trades: hold.trades.map(t => ({ t0: t.entryT, t1: t.exitT, ret: t.ret })) });
  }
  out.assets[a.sym] = {
    bars: cb.length, from: new Date(cb[0]!.t).toISOString(), to: new Date(cb.at(-1)!.t).toISOString(), splitAt: new Date(test[0]!.t).toISOString(),
    integrity: { missingBars: gaps, krakenOverlap: diffs.length, krakenError: krErr, closeDiffBps: diffs.length ? { median: diffs[diffs.length >> 1], p95: diffs[Math.floor(diffs.length * 0.95)], max: diffs.at(-1) } : null },
    baselines: { cash: { netReturn: 0 }, buyHoldHoldout: slim(buyHold(test, COSTS)), buyHoldTrain: slim(buyHold(train, COSTS)) },
    strategies, candles: cb.map(b => ({ time: b.t / 1000, open: b.o, high: b.h, low: b.l, close: b.c })),
  };
  console.log(a.sym, cb.length, "bars", out.assets[a.sym].from.slice(0, 10), "->", out.assets[a.sym].to.slice(0, 16));
}
writeFileSync("data/backtest.json", JSON.stringify(out));
const pct = (x: number | null) => (x == null ? "n/a" : (x * 100).toFixed(2) + "%");
for (const [s, a] of Object.entries<any>(out.assets)) {
  console.log(`\n${s}  bars=${a.bars} gaps=${a.integrity.missingBars} kraken overlap=${a.integrity.krakenOverlap} closeDiffBps=${JSON.stringify(a.integrity.closeDiffBps && Object.fromEntries(Object.entries<number>(a.integrity.closeDiffBps).map(([k, v]) => [k, +v.toFixed(2)])))}`);
  console.log(`  holdout ${a.splitAt.slice(0, 10)}+  buy&hold ${pct(a.baselines.buyHoldHoldout.netReturn)} (maxDD ${pct(a.baselines.buyHoldHoldout.maxDrawdown)})  cash 0.00%`);
  for (const st of a.strategies) console.log(`  ${st.name}${JSON.stringify(st.chosenParams)} train ${pct(st.train.netReturn)} | HOLDOUT ${pct(st.holdout.netReturn)} maxDD ${pct(st.holdout.maxDrawdown)} trades ${st.holdout.nTrades} PF ${st.holdout.profitFactor?.toFixed(2) ?? "n/a"} exp ${pct(st.holdout.expectancy)}`);
}
