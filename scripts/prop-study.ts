import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { coinbaseBars, closedOnly, type Bar } from "../src/adapters/history.ts";
import { backtestLS, propSim, type ResultLS } from "../src/analytics/backtestLS.ts";
import { vwapStrategyLS, type VwapParams } from "../src/analytics/vwap.ts";

// ---- PRE-REGISTERED (fixed before any result was viewed) ----
const COSTS = { feeBps: 10, slippageBps: 5 }, RISK_PER_TRADE = 0.005, MIN_TRAIN_TRADES = 40;
const GRID: { kind: "reversion" | "pullback"; p: VwapParams }[] = [];
for (const kind of ["reversion", "pullback"] as const) for (const k of kind === "reversion" ? [1, 1.5, 2] : [1]) for (const minBars of [4, 8]) for (const stopPct of [0.01, 0.02]) GRID.push({ kind, p: { k, minBars, stopPct } });
const PROP = { targetPct: 0.08, dailyLossPct: 0.05, maxDdPct: 0.10, days: 30 };
const pct = (x: number | null | undefined, d = 2) => x == null ? "n/a" : (x * 100).toFixed(d) + "%";
const run = (b: Bar[], g: typeof GRID[number]) => backtestLS(b, vwapStrategyLS(g.kind, g.p), COSTS, RISK_PER_TRADE / g.p.stopPct);
const line = (r: ResultLS) => `net ${pct(r.netReturn)} ${r.nTrades}t win ${pct(r.winRate, 1)} PF ${r.profitFactor?.toFixed(2) ?? "n/a"} exp/trade ${pct(r.expectancy, 3)} maxDD ${pct(r.maxDrawdown)}`;

async function load(prod: string): Promise<Bar[]> {
  const f = `data/${prod}-1h.json`; if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  const b = closedOnly(await coinbaseBars(prod, "1h", 17500), 36e5); writeFileSync(f, JSON.stringify(b)); return b;
}
const summary: any[] = [];
for (const [sym, prod] of [["BTC", "BTC-USD"], ["ETH", "ETH-USD"], ["SOL", "SOL-USD"]] as const) {
  const bars = await load(prod);
  const gaps = bars.slice(1).filter((b, i) => b.t - bars[i]!.t !== 36e5).length;
  const c1 = Math.floor(bars.length * 0.5), c2 = Math.floor(bars.length * 0.75);
  const train = bars.slice(0, c1), val = bars.slice(c1, c2), test = bars.slice(c2);
  const d = (b: Bar[]) => new Date(b[0]!.t).toISOString().slice(0, 10);
  console.log(`\n== ${sym}: ${bars.length} x 1h ${d(bars)}→${new Date(bars.at(-1)!.t).toISOString().slice(0, 10)} (missing bars ${gaps}) | train ${d(train)} | val ${d(val)} | FINAL TEST ${d(test)}`);
  console.log(`   price ${bars[0]!.c.toFixed(0)} → train end ${train.at(-1)!.c.toFixed(0)} → val end ${val.at(-1)!.c.toFixed(0)} → test end ${test.at(-1)!.c.toFixed(0)}`);
  const rows = GRID.map(g => ({ g, tr: run(train, g), va: run(val, g) }));
  const ok = rows.filter(x => x.tr.nTrades >= MIN_TRAIN_TRADES && x.tr.netReturn > 0 && (x.tr.profitFactor ?? 0) > 1.1 && x.va.netReturn > 0 && (x.va.profitFactor ?? 0) > 1).sort((a, b) => (b.tr.expectancy ?? 0) - (a.tr.expectancy ?? 0));
  console.log(`   configs tried ${GRID.length}; stable on train AND validation: ${ok.length}`);
  const best = [...rows].sort((a, b) => (b.tr.expectancy ?? -1) - (a.tr.expectancy ?? -1))[0]!;
  console.log(`   (for reference) best-by-train ${best.g.kind}${JSON.stringify(best.g.p)} train: ${line(best.tr)} | val: ${line(best.va)}`);
  if (!ok.length) { console.log("   -> NO configuration survives train+validation. Final test NOT run. No tradable edge found here."); summary.push({ sym, edge: false }); continue; }
  const pick = ok[0]!, ft = run(test, pick.g), ft2 = backtestLS(test, vwapStrategyLS(pick.g.kind, pick.g.p), { feeBps: 20, slippageBps: 10 }, RISK_PER_TRADE / pick.g.p.stopPct);
  const ps = propSim(ft.t, ft.equity, PROP);
  console.log(`   SELECTED ${pick.g.kind}${JSON.stringify(pick.g.p)}  train: ${line(pick.tr)}  val: ${line(pick.va)}`);
  console.log(`   FINAL TEST (scored once): ${line(ft)} | at 2x costs: net ${pct(ft2.netReturn)}`);
  console.log(`   prop sim (${PROP.days}d windows, +${PROP.targetPct * 100}% target, ${PROP.dailyLossPct * 100}% daily, ${PROP.maxDdPct * 100}% max DD): ${ps.windows} overlapping windows → pass ${ps.pass} bust ${ps.bust} (daily ${ps.bustReasons.daily}/maxDD ${ps.bustReasons.maxdd}) timeout ${ps.timeout}`);
  summary.push({ sym, edge: true, final: ft.netReturn, pf: ft.profitFactor, trades: ft.nTrades, ps });
}
writeFileSync("data/prop-study.json", JSON.stringify(summary));
