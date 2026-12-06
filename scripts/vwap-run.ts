import { coinbaseBars, closedOnly } from "../src/adapters/history.ts";
import { backtest, type Costs } from "../src/analytics/backtest.ts";
import { vwapStrategy, currentEntry, type VwapParams } from "../src/analytics/vwap.ts";

const TF = 9e5, COSTS: Costs = { feeBps: 10, slippageBps: 5 }, COSTS2: Costs = { feeBps: 20, slippageBps: 10 };
const kinds = ["reversion", "pullback"] as const;
const grid: VwapParams[] = []; for (const k of [1, 1.5, 2]) for (const minBars of [8, 16]) for (const stopPct of [0.01, 0.02]) grid.push({ k, minBars, stopPct });
const pct = (x: number | null | undefined) => x == null ? "n/a" : (x * 100).toFixed(2) + "%";
const MIN_TRADES = 20;
for (const [sym, prod] of [["BTC", "BTC-USD"], ["ETH", "ETH-USD"], ["SOL", "SOL-USD"]] as const) {
  const bars = closedOnly(await coinbaseBars(prod, "15m", 5000), TF);
  const cut = Math.floor(bars.length * 0.6), train = bars.slice(0, cut), test = bars.slice(cut);
  console.log(`\n== ${sym}  ${bars.length} x 15m  ${new Date(bars[0]!.t).toISOString().slice(0, 10)} -> ${new Date(bars.at(-1)!.t).toISOString().slice(0, 16)}Z | holdout from ${new Date(test[0]!.t).toISOString().slice(0, 10)}`);
  for (const kind of kinds) {
    const g = kind === "pullback" ? grid.filter(p => p.k === 1) : grid; // k unused by pullback
    const scored = g.map(p => ({ p, r: backtest(train, vwapStrategy(kind, p), COSTS) })).filter(x => x.r.nTrades >= MIN_TRADES).sort((a, b) => b.r.netReturn - a.r.netReturn);
    if (!scored.length) { console.log(`  ${kind}: no train config reached ${MIN_TRADES} trades -> not evaluated`); continue; }
    const { p, r: tr } = scored[0]!;
    const h = backtest(test, vwapStrategy(kind, p), COSTS), h2 = backtest(test, vwapStrategy(kind, p), COSTS2);
    const validated = h.netReturn > 0 && h.nTrades >= MIN_TRADES && (h.profitFactor ?? 0) >= 1.2 && h2.netReturn > 0;
    console.log(`  ${kind}${JSON.stringify(p)} train ${pct(tr.netReturn)} (${tr.nTrades}t) | HOLDOUT ${pct(h.netReturn)} ${h.nTrades}t PF ${h.profitFactor?.toFixed(2) ?? "n/a"} win ${pct(h.winRate)} exp ${pct(h.expectancy)} maxDD ${pct(h.maxDrawdown)} exposure ${pct(h.exposure)} | 2x costs ${pct(h2.netReturn)} | ${validated ? "PASSES gate" : "FAILS gate -> signals marked UNVALIDATED"}`);
    const sig = currentEntry(bars, kind, p, TF, validated);
    console.log(`    now (${new Date(sig.asOf).toISOString().slice(0, 16)}Z): ${sig.status}${sig.validated ? "" : " [unvalidated]"} — ${sig.reason}${sig.status === "ENTRY" ? ` stop ${sig.stop!.toFixed(2)}` : ""}`);
  }
}
