/** Forward-test report: rebuilds the paper account from the journal and compares it with what the backtest predicted. Read-only. */
import { existsSync, readFileSync } from "node:fs";
import { PaperEngine, type JournalEntry } from "../src/paper/engine.ts";
import { DEFAULT_POLICY } from "../src/paper/risk.ts";
import { D } from "../src/core/decimal.ts";
import { coinbaseBook } from "../src/adapters/history.ts";

const F = "data/paper-journal.jsonl";
if (!existsSync(F)) { console.log("No paper journal yet — nothing traded. (Zero trades is a valid state.)"); process.exit(0); }
const j: JournalEntry[] = readFileSync(F, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l));
const LIM = Number(process.env.AXON_MAX_ORDER_NOTIONAL ?? "1000");
const e = PaperEngine.recover({ ...DEFAULT_POLICY, allowShort: true, approvedStrategies: ["axon-ema-20-50"] }, j);
const marks = new Map<string, ReturnType<typeof D>>();
for (const id of new Set([...e.positions.keys()])) { const b = await coinbaseBook(id); if (b?.mid()) marks.set(id, b.mid()!); }
const fills = j.filter(x => x.k === "fill") as Extract<JournalEntry, { k: "fill" }>[];
const orders = [...e.orders.values()], rej = orders.filter(o => o.state === "rejected");
const eq = e.equity(marks), ret = eq.sub("10000").div("10000", 8).toNumber();
const open = [...e.positions].filter(([, p]) => !p.size.isZero()), missing = open.filter(([k]) => !marks.has(k));
const slip = fills.map(f => f.fill.slippageBps), avgSlip = slip.length ? slip.reduce((a, b) => a + b, 0) / slip.length : null;
console.log(`PAPER FORWARD TEST (simulated; no real orders)  ${new Date().toISOString()}`);
console.log(`orders ${orders.length} | fills ${fills.length} | rejected ${rej.length} | kill switch ${e.killSwitch ? "ON" : "off"}`);
console.log(`equity ${eq.toString().slice(0, 12)} (${(ret * 100).toFixed(2)}% vs 10000 start) | realized net of fees ${e.acct.realized.toString().slice(0, 10)} | fees ${e.acct.fees.toString().slice(0, 8)}`);
console.log(`open positions: ${open.map(([k, p]) => `${k} ${p.size} @ ${p.avg.toString().slice(0, 10)}`).join(", ") || "none"}${missing.length ? "  (WARNING: no live mark for " + missing.map(m => m[0]).join(",") + ")" : ""}`);
console.log(`effective allocation per position ≈ ${(Math.min(0.25, LIM * 0.49 / 10000) * 100).toFixed(1)}% of equity (backtest used 25%) — returns scale with this; compare per-trade % not account %`);
console.log(`avg modelled slippage per fill: ${avgSlip == null ? "n/a" : avgSlip.toFixed(2) + " bps"} (backtest assumed 5 bps/side)`);
if (rej.length) console.log(`rejections: ${[...new Set(rej.flatMap(o => o.risk.reasons))].join(" | ")}`);
// Drift flags vs the validated backtest (final-test per-trade expectancy was +1.4% to +2.6% on 8-14 trades; PF 2.8-3.7; maxDD -4.5% to -7.2%)
const flags: string[] = []; const closedTrades = fills.length / 2;
if (avgSlip != null && avgSlip > 10) flags.push(`slippage ${avgSlip.toFixed(1)} bps is >2x the backtest assumption`);
if (ret < -0.075) flags.push(`drawdown/return ${(ret * 100).toFixed(1)}% is worse than the worst validated max drawdown (-7.2%)`);
if (rej.length > orders.length * 0.3 && orders.length >= 5) flags.push("over 30% of orders rejected by the risk gate: sizing/limits mismatch");
console.log(flags.length ? "DRIFT FLAGS:\n - " + flags.join("\n - ") : "no drift flags");
console.log(closedTrades < 8 ? `NOTE: only ~${Math.floor(closedTrades)} round trips so far; the backtest itself had 8-14. Too few to judge — keep running, do not change parameters.` : "enough round trips to start comparing, but still a small sample.");
