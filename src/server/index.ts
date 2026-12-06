import { createServer } from "node:http";
import { readFile, appendFile, mkdir } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { PaperEngine, type JournalEntry } from "../paper/engine.ts";
import { DEFAULT_POLICY, type RiskPolicy } from "../paper/risk.ts";
import { coinbaseBook } from "../adapters/history.ts";
import { handleWebhook, MAX_BODY } from "./webhook.ts";

const ROOT = process.cwd(), PORT = Number(process.env.PORT ?? 8787), HOST = process.env.HOST ?? "127.0.0.1"; // loopback by default
const approved = (process.env.AXON_APPROVED_STRATEGIES ?? "").split(",").map(s => s.trim()).filter(Boolean);
const policy: RiskPolicy = { ...DEFAULT_POLICY, approvedStrategies: approved, allowShort: process.env.AXON_ALLOW_SHORT === "1" };
const JOURNAL = join(ROOT, "data", "paper-journal.jsonl");
const prior: JournalEntry[] = existsSync(JOURNAL) ? readFileSync(JOURNAL, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
const engine = prior.length ? PaperEngine.recover(policy, prior) : new PaperEngine(policy);
const seen = new Map<string, string>(); for (const o of engine.orders.values()) seen.set(o.clientOrderId, o.clientOrderId);
const SYMBOLS: Record<string, string> = { BTCUSD: "BTC-USD", ETHUSD: "ETH-USD", SOLUSD: "SOL-USD" };

const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const ROUTES: Record<string, string> = { "/": "web/index.html", "/app.js": "web/app.js", "/styles.css": "web/styles.css", "/api/v1/backtest": "data/backtest.json",
  "/vendor/lightweight-charts.js": "node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js" };
const json = (res: any, s: number, b: unknown) => res.writeHead(s, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(b));

createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://x").pathname;
  if (req.method === "POST" && path === "/api/v1/webhook/tradingview") {
    let body = "", over = false;
    for await (const c of req) { body += c; if (body.length > MAX_BODY) { over = true; break; } }
    const r = over ? { status: 413, body: { error: "payload too large" } } : await handleWebhook(body, {
      secret: process.env.AXON_WEBHOOK_SECRET, approvedStrategies: approved, symbols: SYMBOLS, engine, getBook: coinbaseBook, now: Date.now, allocPct: 0.25, seen,
      persist: async e => { await mkdir(join(ROOT, "data"), { recursive: true }); await appendFile(JOURNAL, e.map(x => JSON.stringify(x)).join("\n") + "\n"); } });
    console.log(`[webhook] ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`); // body never logged: contains the secret
    return json(res, r.status, r.body);
  }
  if (req.method === "GET" && path === "/api/v1/paper/status") {
    return json(res, 200, { mode: "paper", live: "disabled (no live adapter exists)", killSwitch: engine.killSwitch, policyVersion: policy.version, approvedStrategies: approved,
      cash: engine.acct.cash, realizedNetOfFees: engine.acct.realized, fees: engine.acct.fees, positions: [...engine.positions].map(([k, v]) => ({ instrument: k, size: v.size, avgEntry: v.avg })),
      orders: [...engine.orders.values()].slice(-50).map(o => ({ id: o.clientOrderId, state: o.state, side: o.intent.side, size: o.intent.size, filled: o.filled, reasons: o.risk.reasons })) });
  }
  const f = req.method === "GET" ? ROUTES[path] : undefined;
  if (!f) return json(res, 404, { error: "not found" });
  try { res.writeHead(200, { "content-type": MIME[extname(f)] ?? "text/plain", "cache-control": "no-store" }).end(await readFile(join(ROOT, f))); }
  catch { json(res, 503, { error: "unavailable", hint: "run: node scripts/run-backtest.ts" }); }
}).listen(PORT, HOST, () => console.log(`AXON http://${HOST}:${PORT}  paper only; webhook ${process.env.AXON_WEBHOOK_SECRET ? "ENABLED" : "disabled (no secret)"}; approved strategies: [${approved.join(", ")}]`));
