import { createHash, timingSafeEqual } from "node:crypto";
import { D } from "../core/decimal.ts";
import type { OrderBook } from "../market/orderbook.ts";
import type { PaperEngine, JournalEntry } from "../paper/engine.ts";

export const MAX_BODY = 4096, MAX_ALERT_AGE_MS = 120_000;
export interface WebhookDeps {
  secret: string | undefined; approvedStrategies: readonly string[]; symbols: Record<string, string>; engine: PaperEngine;
  getBook(product: string): Promise<OrderBook | null>; now(): number; allocPct: number; seen: Map<string, string>; persist?(e: JournalEntry[]): void;
}
export interface WebhookResult { status: number; body: Record<string, unknown> }
const res = (status: number, body: Record<string, unknown>): WebhookResult => ({ status, body });
const h = (s: string) => createHash("sha256").update(s).digest();

/**
 * TradingView alert -> paper order. Trust model: the shared secret authenticates the *sender*; the operator-configured strategy allowlist
 * decides which strategies may act; the deterministic risk gate decides every order. The payload can never set size, mode, price or policy.
 * Expected JSON: {"secret":"…","strategy":"axon-ema-20-50","action":"long|short|flat","symbol":"BTCUSD","time":"{{timenow}}"}
 */
export async function handleWebhook(raw: string, d: WebhookDeps): Promise<WebhookResult> {
  if (raw.length > MAX_BODY) return res(413, { error: "payload too large" });
  if (!d.secret || d.secret.length < 16) return res(503, { error: "webhook disabled: AXON_WEBHOOK_SECRET not set (>=16 chars)" });
  let p: any; try { p = JSON.parse(raw); } catch { return res(400, { error: "invalid json" }); }
  if (!p || typeof p !== "object" || [p.secret, p.strategy, p.action, p.symbol, p.time].some(v => typeof v !== "string")) return res(400, { error: "schema: secret,strategy,action,symbol,time must be strings" });
  if (!timingSafeEqual(h(p.secret), h(d.secret))) return res(401, { error: "unauthorized" });
  if (!/^[\w.-]{1,64}$/.test(p.strategy)) return res(400, { error: "invalid strategy id" });
  if (!d.approvedStrategies.includes(p.strategy)) return res(403, { error: "strategy not approved by operator" });
  if (!["long", "short", "flat"].includes(p.action)) return res(400, { error: "action must be long|short|flat" });
  const product = d.symbols[String(p.symbol).replace(/^.*:/, "").toUpperCase()]; if (!product) return res(400, { error: "symbol not in allowlist" });
  const at = Date.parse(p.time); if (!Number.isFinite(at)) return res(400, { error: "invalid time" });
  const now = d.now(); if (Math.abs(now - at) > MAX_ALERT_AGE_MS) return res(400, { error: "alert stale or from the future" });
  const id = createHash("sha256").update([p.strategy, product, p.action, p.time].join("|")).digest("hex").slice(0, 24);
  const prior = d.seen.get(id); if (prior) return res(200, { duplicate: true, orderId: prior, state: d.engine.orders.get(prior)?.state });
  const book = await d.getBook(product); if (!book || book.state !== "live") return res(503, { error: "no live quote (fail closed)" });
  const t = d.now(); // read the clock AFTER the quote arrives so the quote can never post-date the order
  const mid = book.mid()!, lim = d.engine.limits, eqNow = d.engine.equity(new Map([[product, mid]]));
  // target notional: allocPct of equity, capped so that a full reversal (2x) still fits the per-order limit and the position limit
  let notional = D(d.allocPct).mul(eqNow); const cap1 = lim.maxOrderNotional.mul("0.49"); if (notional.gt(cap1)) notional = cap1; if (notional.gt(lim.maxPositionNotional)) notional = lim.maxPositionNotional;
  const target = p.action === "flat" ? D("0") : notional.div(mid, 8).floorTo("0.000001").mul(D(p.action === "long" ? 1 : -1));
  const cur = d.engine.position(product);
  // Trend strategy: HOLD while direction is unchanged. Never re-size on equity drift (would churn fees).
  if (!cur.isZero() && !target.isZero() && cur.sign() === target.sign()) { d.seen.set(id, "hold"); return res(200, { noop: true, hold: true, reason: "position already in signal direction" }); }
  const delta = target.sub(cur);
  if (delta.isZero()) { d.seen.set(id, "noop"); return res(200, { noop: true, reason: "already at target" }); }
  const before = d.engine.journal.length;
  const order = d.engine.submit({ clientOrderId: id, instrumentId: product, side: delta.sign() > 0 ? "buy" : "sell", size: delta.abs().toString(), mode: "paper", createdAt: t,
    signal: { id, strategyId: p.strategy, origin: "webhook", createdAt: t, expiresAt: t + MAX_ALERT_AGE_MS } }, book, t);
  d.seen.set(id, id); d.persist?.(d.engine.journal.slice(before));
  return res(200, { orderId: id, state: order.state, filled: order.filled, risk: { approved: order.risk.approved, reasons: order.risk.reasons, policyVersion: order.risk.policyVersion }, mode: "paper" });
}
