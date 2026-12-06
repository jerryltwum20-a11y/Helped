import { createServer } from "node:http";
import { readFile, appendFile, mkdir } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { PaperEngine, type JournalEntry } from "../paper/engine.ts";
import { DEFAULT_POLICY, type RiskPolicy } from "../paper/risk.ts";
import { coinbaseBook } from "../adapters/history.ts";
import { handleWebhook, MAX_BODY } from "./webhook.ts";
import { createHash, timingSafeEqual } from "node:crypto";

const ROOT = process.cwd(), PORT = Number(process.env.PORT ?? 8787), HOST = process.env.HOST ?? "127.0.0.1"; // loopback by default
const approved = (process.env.AXON_APPROVED_STRATEGIES ?? "").split(",").map(s => s.trim()).filter(Boolean);
const num = (k: string, d: string) => { const v = process.env[k]; if (v === undefined) return d; if (!/^\d+(\.\d+)?$/.test(v)) throw new Error(`${k} must be a positive number`); return v; };
// Operator-set limits (env), never settable via any API. Defaults are conservative; the 25%-allocation backtest needs order cap >= ~$5,100 on a $10k account.
const policy: RiskPolicy = { ...DEFAULT_POLICY, approvedStrategies: approved, allowShort: process.env.AXON_ALLOW_SHORT === "1",
  maxOrderNotional: num("AXON_MAX_ORDER_NOTIONAL", DEFAULT_POLICY.maxOrderNotional), maxPositionNotional: num("AXON_MAX_POSITION_NOTIONAL", DEFAULT_POLICY.maxPositionNotional), maxPortfolioNotional: num("AXON_MAX_PORTFOLIO_NOTIONAL", DEFAULT_POLICY.maxPortfolioNotional),
  maxSpreadBps: Number(num("AXON_MAX_SPREAD_BPS", String(DEFAULT_POLICY.maxSpreadBps))) };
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
  if (req.method === "POST" && path === "/api/v1/ops/kill") { // operator only: separate token from the webhook secret; agents/alerts never hold it
    const tok = process.env.AXON_ADMIN_TOKEN, got = String(req.headers.authorization ?? "").replace(/^Bearer /, "");
    if (!tok || tok.length < 16) return json(res, 503, { error: "admin endpoint disabled: AXON_ADMIN_TOKEN not set (>=16 chars)" });
    const h = (x: string) => createHash("sha256").update(x).digest();
    if (!timingSafeEqual(h(got), h(tok))) return json(res, 401, { error: "unauthorized" });
    let body = ""; for await (const c of req) { body += c; if (body.length > 256) return json(res, 413, { error: "too large" }); }
    let on: unknown; try { on = JSON.parse(body).on; } catch { /* fallthrough */ }
    if (typeof on !== "boolean") return json(res, 400, { error: "body must be {\"on\": true|false}" });
    const before = engine.journal.length; engine.setKill(on, "operator", Date.now());
    await mkdir(join(ROOT, "data"), { recursive: true }); await appendFile(JOURNAL, engine.journal.slice(before).map(x => JSON.stringify(x)).join("\n") + "\n");
    console.log(`[ops] kill switch ${on ? "ENGAGED" : "released"}`);
    return json(res, 200, { killSwitch: engine.killSwitch, note: "blocks new orders; open positions are NOT auto-flattened", openPositions: [...engine.positions].filter(([, p]) => !p.size.isZero()).map(([k, p]) => ({ instrument: k, size: p.size })) });
  }
  if (req.method === "GET" && path === "/api/v1/paper/status") {
    return json(res, 200, { mode: "paper", live: "disabled (no live adapter exists)", killSwitch: engine.killSwitch, policyVersion: policy.version, approvedStrategies: approved, limits: { maxOrderNotional: policy.maxOrderNotional, maxPositionNotional: policy.maxPositionNotional, maxPortfolioNotional: policy.maxPortfolioNotional, allowShort: policy.allowShort },
      cash: engine.acct.cash, realizedNetOfFees: engine.acct.realized, fees: engine.acct.fees, positions: [...engine.positions].map(([k, v]) => ({ instrument: k, size: v.size, avgEntry: v.avg })),
      orders: [...engine.orders.values()].slice(-50).map(o => ({ id: o.clientOrderId, state: o.state, side: o.intent.side, size: o.intent.size, filled: o.filled, reasons: o.risk.reasons })) });
  }
  const f = req.method === "GET" ? ROUTES[path] : undefined;
  if (!f) return json(res, 404, { error: "not found" });
  try { res.writeHead(200, { "content-type": MIME[extname(f)] ?? "text/plain", "cache-control": "no-store" }).end(await readFile(join(ROOT, f))); }
  catch { json(res, 503, { error: "unavailable", hint: "run: node scripts/run-backtest.ts" }); }
}).listen(PORT, HOST, () => console.log(`AXON http://${HOST}:${PORT}  paper only; webhook ${process.env.AXON_WEBHOOK_SECRET ? "ENABLED" : "disabled (no secret)"}; approved strategies: [${approved.join(", ")}]`));
