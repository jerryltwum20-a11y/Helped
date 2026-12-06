import { createHash } from "node:crypto";

export type EventType = "trade" | "quote" | "book_snapshot" | "book_delta" | "candle" | "funding" | "open_interest" | "liquidation" | "news";
export type Quality = "ok" | "stale" | "gap" | "inferred" | "quarantined";

/** Normalized event envelope. `available_at` is when the datum became knowable (used for point-in-time replay). */
export interface EventEnvelope<P = unknown> {
  event_id: string;
  schema_version: 1;
  event_type: EventType;
  source_id: string;
  venue_id: string;
  instrument_id: string;
  event_time: number;   // epoch ms UTC, provider event time
  received_at: number;  // epoch ms UTC, local arrival
  available_at: number; // >= received_at; backtests must not use before this
  sequence?: number;
  quality: Quality;
  payload: P;
  provenance: { provider_version: string; raw_ref?: string };
}

export interface TradePayload {
  trade_id: string;
  price: string;      // exact decimal string
  size: string;       // base units, exact decimal string
  side: "buy" | "sell" | "unknown"; // aggressor side
  side_method: "provider" | "tick_rule" | "unknown";
}

export const deterministicId = (...parts: (string | number)[]) =>
  createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 32);

export interface Quarantined { reason: string; raw: unknown; at: number }

/** Bounded idempotent sink: dedupes by event_id, quarantines malformed events, never throws on bad input. */
export class EventSink {
  private seen = new Set<string>();
  private order: string[] = [];
  readonly quarantine: Quarantined[] = [];
  accepted = 0; duplicates = 0;
  constructor(private maxSeen = 100_000, private maxQuarantine = 1000) {}

  ingest<P>(e: EventEnvelope<P>, validate?: (e: EventEnvelope<P>) => string | null): boolean {
    const bad = baseValidate(e) ?? validate?.(e) ?? null;
    if (bad) { this.q(bad, e); return false; }
    if (this.seen.has(e.event_id)) { this.duplicates++; return false; }
    this.seen.add(e.event_id); this.order.push(e.event_id);
    if (this.order.length > this.maxSeen) this.seen.delete(this.order.shift()!);
    this.accepted++; return true;
  }
  private q(reason: string, raw: unknown) {
    this.quarantine.push({ reason, raw, at: Date.now() });
    if (this.quarantine.length > this.maxQuarantine) this.quarantine.shift();
  }
}

function baseValidate(e: EventEnvelope): string | null {
  if (!e || typeof e !== "object") return "not an object";
  if (!e.event_id || !e.instrument_id || !e.venue_id) return "missing identity fields";
  if (!Number.isFinite(e.event_time) || e.event_time <= 0) return "invalid event_time";
  if (!Number.isFinite(e.received_at)) return "invalid received_at";
  if (!(e.available_at >= e.received_at)) return "available_at precedes received_at";
  return null;
}

export function validateTrade(e: EventEnvelope<TradePayload>): string | null {
  const p = e.payload;
  if (!p || typeof p.price !== "string" || typeof p.size !== "string") return "trade payload not decimal strings";
  if (!/^\d+(\.\d+)?$/.test(p.price) || !/^\d+(\.\d+)?$/.test(p.size)) return "trade price/size malformed";
  if (/^0+(\.0+)?$/.test(p.price)) return "trade price must be positive";
  if (!["buy", "sell", "unknown"].includes(p.side)) return "invalid side";
  return null;
}
