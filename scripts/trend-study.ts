import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { coinbaseBars, closedOnly, type Bar } from "../src/adapters/history.ts";
import { backtestLS, propSim, type ResultLS } from "../src/analytics/backtestLS.ts";
import { donchian, emaTrend, resample } from "../src/analytics/trend.ts";
import type { DirStrategy } from "../src/analytics/vwap.ts";

// ---- PRE-REGISTERED before viewing results ----
const COSTS = { feeBps: 10, slippageBps: 5 }, ALLOC = 0.25, MIN_TRAIN_TRADES = 15; // fixed 25% of equity per position, no leverage
const CFG: { name: string; tf: "1d" | "4h"; mk: () => DirStrategy }[] = [];
for (const tf of ["1d", "4h"] as const) {
  for (const n of [20, 55]) CFG.push({ name: `donchian${n}`, tf, mk: () => donchian(n) });
  for (const [f, s] of [[20, 50], [50, 200]]) CFG.push({ name: `ema${f}/${s}`, tf, mk: () => emaTrend(f!, s!) });
}
const PROP = { targetPct: 0.08, dailyLossPct: 0.05, maxDdPct: 0.10, days: 30 };
const pct = (x: number | null | undefined, d = 2) => x == null ? "n/a" : (x * 100).toFixed(d) + "%";
const line = (r: ResultLS) => `net ${pct(r.netReturn)} ${r.nTrades}t win ${pct(r.winRate, 0)} PF ${r.profitFactor?.toFixed(2) ?? "n/a"} exp ${pct(r.expectancy, 2)} maxDD ${pct(r.maxDrawdown)}`;
const run = (b: Bar[], c: typeof CFG[number], costs = COSTS) => backtestLS(b, c.mk(), costs, ALLOC);
const day = (t: number) => new Date(t).toISOString().slice(0, 10);

async function daily(prod: string): Promise<Bar[]> {
  const f = `data/${prod}-1d.json`; if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  const b = closedOnly(await coinbaseBars(prod, "1d", 2000), 864e5); writeFileSync(f, JSON.stringify(b)); return b;
}
for (const [sym, prod] of [["BTC", "BTC-USD"], ["ETH", "ETH-USD"], ["SOL", "SOL-USD"]] as const) {
  const d1 = await daily(prod), h1: Bar[] = JSON.parse(readFileSync(`data/${prod}-1h.json`, "utf8"));
  const data = { "1d": d1, "4h": resample(h1, 4) };
  console.log(`\n== ${sym}: daily ${d1.length} bars ${day(d1[0]!.t)}→${day(d1.at(-1)!.t)} | 4h ${data["4h"].length} bars ${day(data["4h"][0]!.t)}→`);
  const survivors: any[] = []; const table: string[] = [];
  for (const c of CFG) {
    const b = data[c.tf], c1 = Math.floor(b.length * 0.5), c2 = Math.floor(b.length * 0.75);
    const tr = run(b.slice(0, c1), c), va = run(b.slice(c1, c2), c);
    const stable = tr.nTrades >= MIN_TRAIN_TRADES && tr.netReturn > 0 && (tr.profitFactor ?? 0) > 1.1 && va.netReturn > 0 && (va.profitFactor ?? 0) > 1;
    table.push(`   ${stable ? "✔" : "✘"} ${c.tf} ${c.name.padEnd(12)} train: ${line(tr)} | val: ${line(va)}`);
    if (stable) survivors.push({ c, b, c2, tr, va });
  }
  console.log(table.join("\n"));
  if (!survivors.length) { console.log("   -> no config stable on train AND validation; final test not run."); continue; }
  survivors.sort((a, b) => (b.tr.expectancy ?? 0) - (a.tr.expectancy ?? 0)); const s = survivors[0];
  const test = s.b.slice(s.c2), ft = run(test, s.c), ft2 = run(test, s.c, { feeBps: 20, slippageBps: 10 });
  const bh = (test.at(-1).c / test[0].o - 1);
  console.log(`   SELECTED ${s.c.tf} ${s.c.name}. FINAL TEST ${day(test[0].t)}→${day(test.at(-1).t)} (scored once): ${line(ft)} | 2x costs ${pct(ft2.netReturn)} | buy&hold ${pct(bh)}`);
  const ps = propSim(ft.t, ft.equity, PROP); console.log(`   prop sim: ${ps.windows} overlapping windows → pass ${ps.pass} bust ${ps.bust} timeout ${ps.timeout}`);
}
