import { readFileSync } from "node:fs";
import { backtestLS } from "../src/analytics/backtestLS.ts";
import { emaTrend } from "../src/analytics/trend.ts";
const pct = (x: number) => (x * 100).toFixed(2) + "%";
for (const p of ["BTC-USD", "ETH-USD"]) {
  const all = JSON.parse(readFileSync(`data/${p}-1d.json`, "utf8")); const d = (t: number) => new Date(t).toISOString().slice(0, 10);
  for (const [label, from] of [["all available", 0], ["since 2023-01-01", Date.parse("2023-01-01")], ["since 2025-01-01", Date.parse("2025-01-01")]] as const) {
    const bars = all.filter((b: any) => b.t >= from), r = backtestLS(bars, emaTrend(20, 50), { feeBps: 10, slippageBps: 0 }, 0.25);
    const w = r.trades.filter(t => t.equityRet > 0).length;
    console.log(`${p} ${label.padEnd(17)} ${d(bars[0].t)}→${d(bars.at(-1).t)} | net ${pct(r.netReturn)} | trades ${r.nTrades} (L${r.trades.filter(t => t.side === 1).length}/S${r.trades.filter(t => t.side === -1).length}) | win ${w}/${r.nTrades} | PF ${r.profitFactor?.toFixed(2)} | maxDD(close-to-close) ${pct(r.maxDrawdown)}`);
  }
}
