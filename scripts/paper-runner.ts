/** Run once per day shortly after 00:00 UTC (cron). Computes the daily signal from CLOSED Coinbase bars and posts it to the local webhook (same path as a TradingView alert). */
import { coinbaseBars, closedOnly } from "../src/adapters/history.ts";
import { dailyAction } from "../src/analytics/signal.ts";

const URL_ = process.env.AXON_URL ?? "http://127.0.0.1:8787", SECRET = process.env.AXON_WEBHOOK_SECRET;
if (!SECRET) { console.error("AXON_WEBHOOK_SECRET not set; refusing to run"); process.exit(2); }
const SYMS: [string, string][] = [["BTCUSD", "BTC-USD"], ["ETHUSD", "ETH-USD"]]; // the two assets whose daily EMA20/50 passed validation
const now = Date.now();
for (const [sym, prod] of SYMS) {
  const bars = closedOnly(await coinbaseBars(prod, "1d", 120), 864e5, now), sig = dailyAction(bars, now);
  if (!sig) { console.log(`${sym}: no signal (insufficient/unclosed data) — no action`); continue; }
  const r = await fetch(`${URL_}/api/v1/webhook/tradingview`, { method: "POST", signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ secret: SECRET, strategy: sig.strategy, action: sig.action, symbol: sym, time: new Date().toISOString() }) });
  const b: any = await r.json().catch(() => ({}));
  console.log(`${new Date().toISOString()} ${sym} signal=${sig.action} (${sig.reason}) -> HTTP ${r.status} ${b.state ?? b.error ?? (b.noop ? "noop" : "")} ${b.risk?.reasons?.join("; ") ?? ""}`);
}
