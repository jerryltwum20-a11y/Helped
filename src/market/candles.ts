import { Decimal, D } from "../core/decimal.ts";
import type { EventEnvelope, TradePayload } from "../core/envelope.ts";

export const TF_MS: Record<string, number> = {
  "1s": 1e3, "5s": 5e3, "15s": 15e3, "30s": 30e3, "1m": 6e4, "3m": 18e4, "5m": 3e5, "15m": 9e5, "30m": 18e5,
  "1h": 36e5, "4h": 144e5, "1d": 864e5,
};
export type Timeframe = keyof typeof TF_MS | "1w" | "1mo";

/** Start (epoch ms, UTC) of the bucket containing t. 1w = Monday 00:00 UTC; 1mo = first of month UTC. */
export function bucketStart(t: number, tf: Timeframe): number {
  if (tf === "1w") { const day = 864e5; const d0 = Math.floor(t / day) * day; const dow = (new Date(d0).getUTCDay() + 6) % 7; return d0 - dow * day; }
  if (tf === "1mo") { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); }
  const ms = TF_MS[tf]; if (!ms) throw new RangeError(`unsupported timeframe ${tf}`);
  return Math.floor(t / ms) * ms;
}
export function bucketEnd(start: number, tf: Timeframe): number {
  if (tf === "1w") return start + 7 * 864e5;
  if (tf === "1mo") { const d = new Date(start); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); }
  return start + TF_MS[tf]!;
}

export interface Candle {
  start: number; end: number;
  open: string; high: string; low: string; close: string;
  volume: string; quoteNotional: string; trades: number;
  /** complete: bucket closed AND watermark passed it. missing_feed: no trades and overlaps a known feed gap. no_trade: observed-empty. */
  status: "incomplete" | "complete" | "no_trade" | "missing_feed";
}
interface T { time: number; seq: number; id: string; price: Decimal; size: Decimal }

/** Aggregates real trades into candles. Late/out-of-order trades are folded in by deterministic re-sort. No forward fill. */
export class CandleBuilder {
  private buckets = new Map<number, Map<string, T>>();
  private gaps: [number, number][] = [];
  watermark = 0;
  constructor(readonly tf: Timeframe) {}

  addTrade(e: EventEnvelope<TradePayload>): boolean {
    const key = e.payload.trade_id;
    const start = bucketStart(e.event_time, this.tf);
    let b = this.buckets.get(start); if (!b) this.buckets.set(start, b = new Map());
    if (b.has(key)) return false; // duplicate
    b.set(key, { time: e.event_time, seq: e.sequence ?? 0, id: key, price: D(e.payload.price), size: D(e.payload.size) });
    this.watermark = Math.max(this.watermark, e.event_time);
    return true;
  }
  /** Declare an interval where the feed was known disconnected/gapped. */
  markFeedGap(from: number, to: number) { this.gaps.push([from, to]); }
  advanceWatermark(t: number) { this.watermark = Math.max(this.watermark, t); }

  /** Candles in [from, to). Empty buckets are emitted explicitly as no_trade / missing_feed, never filled with prior close. */
  range(from: number, to: number): Candle[] {
    const out: Candle[] = [];
    for (let s = bucketStart(from, this.tf); s < to; s = bucketEnd(s, this.tf)) out.push(this.build(s));
    return out;
  }
  private build(start: number): Candle {
    const end = bucketEnd(start, this.tf);
    const b = this.buckets.get(start);
    const closed = this.watermark >= end;
    if (!b || b.size === 0) {
      const gapped = this.gaps.some(([a, z]) => a < end && z > start);
      return { start, end, open: "", high: "", low: "", close: "", volume: "0", quoteNotional: "0", trades: 0, status: gapped ? "missing_feed" : closed ? "no_trade" : "incomplete" };
    }
    const ts = [...b.values()].sort((x, y) => x.time - y.time || x.seq - y.seq || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    let hi = ts[0]!.price, lo = ts[0]!.price, vol = Decimal.zero, qn = Decimal.zero;
    for (const t of ts) { if (t.price.gt(hi)) hi = t.price; if (t.price.lt(lo)) lo = t.price; vol = vol.add(t.size); qn = qn.add(t.price.mul(t.size)); }
    return { start, end, open: ts[0]!.price.toString(), high: hi.toString(), low: lo.toString(), close: ts[ts.length - 1]!.price.toString(),
      volume: vol.toString(), quoteNotional: qn.toString(), trades: ts.length, status: closed ? "complete" : "incomplete" };
  }
}

/** Heikin-Ashi derived from completed-or-not candles; skips empty candles without bridging them. */
export function heikinAshi(cs: Candle[]) {
  const out: { start: number; open: number; high: number; low: number; close: number }[] = [];
  let prev: { open: number; close: number } | null = null;
  for (const c of cs) {
    if (!c.open) { prev = null; continue; }
    const o = +c.open, h = +c.high, l = +c.low, cl = +c.close;
    const haC: number = (o + h + l + cl) / 4; const haO: number = prev ? (prev.open + prev.close) / 2 : (o + cl) / 2;
    out.push({ start: c.start, open: haO, high: Math.max(h, haO, haC), low: Math.min(l, haO, haC), close: haC });
    prev = { open: haO, close: haC };
  }
  return out;
}
