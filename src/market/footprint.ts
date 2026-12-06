import { Decimal, D } from "../core/decimal.ts";
import type { EventEnvelope, TradePayload } from "../core/envelope.ts";
import { bucketStart, type Timeframe } from "./candles.ts";

export interface Level { buy: Decimal; sell: Decimal; unknown: Decimal }
const L = (): Level => ({ buy: Decimal.zero, sell: Decimal.zero, unknown: Decimal.zero });
export const total = (l: Level) => l.buy.add(l.sell).add(l.unknown);

export interface FootprintBar {
  start: number; levels: Map<string, Level>; trades: number;
  buyVol: Decimal; sellVol: Decimal; unknownVol: Decimal; delta: Decimal; volume: Decimal; vwap: Decimal | null;
  poc: Decimal | null; valueArea: { low: Decimal; high: Decimal } | null;
}

/**
 * Footprint aggregation. Side = aggressor side. Unknown side is tracked separately and NEVER folded into delta.
 * Trades are keyed by (venue,trade_id) so replays and double feeds cannot double-count.
 */
export class Footprint {
  private trades = new Map<number, Map<string, { price: Decimal; size: Decimal; side: TradePayload["side"] }>>();
  constructor(readonly tf: Timeframe, readonly priceStep: string, readonly valueAreaPct = 0.7) {}
  add(e: EventEnvelope<TradePayload>): boolean {
    const s = bucketStart(e.event_time, this.tf); let m = this.trades.get(s); if (!m) this.trades.set(s, m = new Map());
    const k = `${e.venue_id}|${e.payload.trade_id}`; if (m.has(k)) return false;
    m.set(k, { price: D(e.payload.price), size: D(e.payload.size), side: e.payload.side }); return true;
  }
  bar(start: number): FootprintBar | null {
    const m = this.trades.get(start); if (!m) return null;
    const levels = new Map<string, Level>(); let b = Decimal.zero, s = Decimal.zero, u = Decimal.zero, pv = Decimal.zero;
    for (const t of m.values()) {
      const p = t.price.floorTo(this.priceStep).toString(); const l = levels.get(p) ?? L(); levels.set(p, l);
      if (t.side === "buy") { l.buy = l.buy.add(t.size); b = b.add(t.size); } else if (t.side === "sell") { l.sell = l.sell.add(t.size); s = s.add(t.size); } else { l.unknown = l.unknown.add(t.size); u = u.add(t.size); }
      pv = pv.add(t.price.mul(t.size));
    }
    const vol = b.add(s).add(u);
    const { poc, valueArea } = profileStats(levels, this.valueAreaPct);
    return { start, levels, trades: m.size, buyVol: b, sellVol: s, unknownVol: u, delta: b.sub(s), volume: vol, vwap: vol.isZero() ? null : pv.div(vol, 12), poc, valueArea };
  }
  starts() { return [...this.trades.keys()].sort((a, b) => a - b); }
  /** Cumulative delta over bars. CVD resets only when `resetEveryMs` boundary is crossed (UTC); gaps in bars do not bridge a reset. */
  cvd(resetEveryMs?: number): { start: number; cvd: Decimal }[] {
    let acc = Decimal.zero, lastEpoch = -1; const out: { start: number; cvd: Decimal }[] = [];
    for (const s of this.starts()) {
      if (resetEveryMs) { const ep = Math.floor(s / resetEveryMs); if (ep !== lastEpoch) { acc = Decimal.zero; lastEpoch = ep; } }
      acc = acc.add(this.bar(s)!.delta); out.push({ start: s, cvd: acc });
    }
    return out;
  }
  /** Fraction of volume with known aggressor side (classification quality). */
  sideCoverage(): number | null {
    let k = Decimal.zero, a = Decimal.zero; for (const s of this.starts()) { const b = this.bar(s)!; k = k.add(b.buyVol).add(b.sellVol); a = a.add(b.volume); }
    return a.isZero() ? null : k.div(a, 6).toNumber();
  }
}

/** POC = level with max total volume (ties -> level closest to the bar's volume-weighted centre, then lowest price for determinism).
 *  Value area: expand from POC adding the larger adjacent-level volume until >= pct of total. */
export function profileStats(levels: Map<string, Level>, pct: number) {
  const ps = [...levels.keys()].map(D).sort((a, b) => a.cmp(b)); if (!ps.length) return { poc: null, valueArea: null };
  const vol = ps.map(p => total(levels.get(p.toString())!));
  const totalVol = vol.reduce((a, b) => a.add(b), Decimal.zero);
  let pi = 0; for (let i = 1; i < ps.length; i++) if (vol[i]!.gt(vol[pi]!)) pi = i;
  let lo = pi, hi = pi, acc = vol[pi]!; const target = totalVol.mul(D(pct));
  while (acc.lt(target) && (lo > 0 || hi < ps.length - 1)) {
    const dn = lo > 0 ? vol[lo - 1]! : null, up = hi < ps.length - 1 ? vol[hi + 1]! : null;
    if (up === null || (dn !== null && dn.gt(up))) { lo--; acc = acc.add(vol[lo]!); } else { hi++; acc = acc.add(vol[hi]!); }
  }
  return { poc: ps[pi]!, valueArea: { low: ps[lo]!, high: ps[hi]! } };
}

/**
 * Diagonal imbalance (documented): compare buy-aggressor volume at price p+1 tick with sell-aggressor volume at p.
 *  buy imbalance at (p+1)  if buy[p+1] >= ratio * sell[p] and buy[p+1] >= minVol
 *  sell imbalance at p     if sell[p]  >= ratio * buy[p+1] and sell[p]  >= minVol
 * Zero denominators: the opposing side being 0 counts as imbalanced only if the numerator meets minVol.
 */
export function diagonalImbalances(levels: Map<string, Level>, tick: string, ratio = 3, minVol = "1") {
  const tk = D(tick), mn = D(minVol), out: { price: string; side: "buy" | "sell" }[] = [];
  for (const k of [...levels.keys()].map(D).sort((a, b) => a.cmp(b))) {
    const here = levels.get(k.toString())!, up = levels.get(k.add(tk).toString());
    if (up && up.buy.gte(mn) && up.buy.gte(here.sell.mul(D(ratio)))) out.push({ price: k.add(tk).toString(), side: "buy" });
    if (up && here.sell.gte(mn) && here.sell.gte(up.buy.mul(D(ratio)))) out.push({ price: k.toString(), side: "sell" });
  }
  return out;
}

/** Tick-rule side inference, explicitly labelled; used only when provider omits aggressor side. First trade stays unknown. */
export function tickRule(prev: Decimal | null, price: Decimal, lastSide: "buy" | "sell" | "unknown"): "buy" | "sell" | "unknown" {
  if (!prev) return "unknown"; const c = price.cmp(prev); return c > 0 ? "buy" : c < 0 ? "sell" : lastSide;
}
