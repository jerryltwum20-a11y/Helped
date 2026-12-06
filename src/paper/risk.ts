import { createHash } from "node:crypto";
import { Decimal, D } from "../core/decimal.ts";

export interface RiskPolicy {
  version: number;
  maxOrderNotional: string; maxPositionNotional: string; maxPortfolioNotional: string;
  maxOpenOrders: number; maxDailyLoss: string; maxSpreadBps: number; maxQuoteAgeMs: number;
  signalTtlMs: number; cooldownMs: number; leverageCap: 1; // paper default: no leverage
  approvedStrategies: readonly string[]; allowShort: boolean;
}
export interface Signal { id: string; strategyId: string; origin: "strategy" | "webhook" | "llm" | "external"; createdAt: number; expiresAt: number }
export interface OrderIntent { clientOrderId: string; instrumentId: string; side: "buy" | "sell"; size: string; mode: string; signal: Signal; createdAt: number }
export interface RiskContext {
  now: number; quote: { bid: string; ask: string; at: number; bookValid: boolean } | null;
  positionSize: Decimal; /* signed base units */ portfolioNotional: Decimal; openOrders: number; dailyPnl: Decimal;
  lastOrderAt: number | null; killSwitch: boolean; seenClientIds: ReadonlySet<string>;
}
export interface RiskDecision { approved: boolean; reasons: string[]; policyVersion: number; policyHash: string; at: number }

const resultingAbs = (pos: Decimal, side: "buy" | "sell", sz: Decimal) => (side === "buy" ? pos.add(sz) : pos.sub(sz)).abs();
export const policyHash = (p: RiskPolicy) => createHash("sha256").update(JSON.stringify(p)).digest("hex").slice(0, 16);

/** Deterministic, fail-closed gate. Pure function: no LLM input can alter policy or bypass a reason. */
export function riskCheck(p: RiskPolicy, o: OrderIntent, c: RiskContext): RiskDecision {
  const r: string[] = [];
  if (o.mode !== "paper") r.push(`mode '${o.mode}' not permitted (paper only)`);
  if (c.killSwitch) r.push("kill switch engaged");
  if (c.seenClientIds.has(o.clientOrderId)) r.push("duplicate clientOrderId");
  const s = o.signal;
  if (s.origin !== "strategy" && s.origin !== "webhook") r.push(`signal origin '${s.origin}' cannot create orders`);
  if (!p.approvedStrategies.includes(s.strategyId)) r.push(`strategy '${s.strategyId}' not approved`);
  if (!(s.expiresAt > c.now)) r.push("signal expired");
  if (s.expiresAt - s.createdAt > p.signalTtlMs) r.push("signal ttl exceeds policy");
  let size: Decimal | null = null; let reduces = false;
  try { size = D(o.size); if (size.sign() <= 0) r.push("size must be positive"); } catch { r.push("size invalid"); }
  if (!c.quote) r.push("no quote (fail closed)");
  else if (!c.quote.bookValid) r.push("book invalid");
  else if (c.now - c.quote.at > p.maxQuoteAgeMs || c.quote.at > c.now) r.push("quote stale");
  else if (size && size.sign() > 0) {
    const bid = D(c.quote.bid), ask = D(c.quote.ask), mid = bid.add(ask).div("2");
    const spread = ask.sub(bid).div(mid).toNumber() * 1e4;
    if (spread > p.maxSpreadBps) r.push(`spread ${spread.toFixed(1)}bps > ${p.maxSpreadBps}`);
    const px = o.side === "buy" ? ask : bid, notional = px.mul(size);
    reduces = resultingAbs(c.positionSize, o.side, size).lt(c.positionSize.abs());
    if (notional.gt(p.maxOrderNotional)) r.push("order notional exceeds limit");
    const resulting = o.side === "buy" ? c.positionSize.add(size) : c.positionSize.sub(size);
    if (resulting.sign() < 0 && !p.allowShort) r.push("shorting not permitted by policy");
    if (resulting.abs().mul(mid).gt(p.maxPositionNotional)) r.push("position notional exceeds limit");
    const grossAfter = c.portfolioNotional.sub(c.positionSize.abs().mul(mid)).add(resulting.abs().mul(mid));
    if (resulting.abs().gt(c.positionSize.abs()) && grossAfter.gt(p.maxPortfolioNotional)) r.push("portfolio notional exceeds limit");
  }
  if (c.openOrders >= p.maxOpenOrders) r.push("too many open orders");
  if (c.dailyPnl.lte(D(p.maxDailyLoss).neg())) r.push("daily loss limit hit");
  if (!reduces && c.lastOrderAt !== null && o.createdAt - c.lastOrderAt < p.cooldownMs) r.push("cooldown active");
  return { approved: r.length === 0, reasons: r, policyVersion: p.version, policyHash: policyHash(p), at: c.now };
}
export const DEFAULT_POLICY: RiskPolicy = Object.freeze({
  version: 1, maxOrderNotional: "1000", maxPositionNotional: "2000", maxPortfolioNotional: "5000", maxOpenOrders: 5, maxDailyLoss: "200",
  maxSpreadBps: 15, maxQuoteAgeMs: 3000, signalTtlMs: 300_000, cooldownMs: 10_000, leverageCap: 1, approvedStrategies: Object.freeze([]) as readonly string[], allowShort: false,
});
