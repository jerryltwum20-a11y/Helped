import { Decimal, D } from "../core/decimal.ts";

export type BookState = "empty" | "live" | "invalid"; // invalid: gap/crossed -> must not be used for decisions
export interface Level { price: string; size: string }
export interface BookUpdate { seq: number; bids: Level[]; asks: Level[] } // size "0" removes the level

/** L2 book with strict sequence checking. On a gap or cross it invalidates itself and buffers deltas until resnapshot. */
export class OrderBook {
  private bids = new Map<string, Decimal>();
  private asks = new Map<string, Decimal>();
  state: BookState = "empty";
  invalidReason: string | null = null;
  lastSeq = -1; lastEventTime = 0;
  private buffer: BookUpdate[] = [];
  constructor(readonly venue: string, readonly instrumentId: string, private maxBuffer = 10_000) {}

  applySnapshot(seq: number, bids: Level[], asks: Level[], eventTime: number) {
    this.bids.clear(); this.asks.clear();
    for (const l of bids) this.set(this.bids, l); for (const l of asks) this.set(this.asks, l);
    this.lastSeq = seq; this.lastEventTime = eventTime; this.state = "live"; this.invalidReason = null;
    if (this.isCrossed()) return this.invalidate("crossed snapshot");
    // replay buffered deltas that are newer than the snapshot, in order, requiring contiguity
    const pending = this.buffer.filter(u => u.seq > seq).sort((a, b) => a.seq - b.seq); this.buffer = [];
    for (const u of pending) { if (!this.applyDelta(u, eventTime)) break; }
  }
  /** Returns false if the book is (now) invalid and a resnapshot is required. */
  applyDelta(u: BookUpdate, eventTime: number): boolean {
    if (this.state !== "live") { if (this.buffer.length < this.maxBuffer) this.buffer.push(u); return false; }
    if (u.seq <= this.lastSeq) return true; // stale/duplicate, ignore
    if (u.seq !== this.lastSeq + 1) { this.invalidate(`sequence gap ${this.lastSeq}->${u.seq}`); this.buffer.push(u); return false; }
    for (const l of u.bids) this.set(this.bids, l); for (const l of u.asks) this.set(this.asks, l);
    this.lastSeq = u.seq; this.lastEventTime = Math.max(this.lastEventTime, eventTime);
    if (this.isCrossed()) { this.invalidate("crossed book"); return false; }
    return true;
  }
  private invalidate(reason: string) { this.state = "invalid"; this.invalidReason = reason; }
  private set(side: Map<string, Decimal>, l: Level) { const p = D(l.price).toString(); const s = D(l.size); if (s.isZero()) side.delete(p); else side.set(p, s); }
  private isCrossed() { const b = this.bestBid(), a = this.bestAsk(); return !!(b && a && b.price.gte(a.price)); }

  bestBid() { return top(this.bids, true); }
  bestAsk() { return top(this.asks, false); }
  /** Sorted levels, best first. Returns [] if the book is not live (never serve invalid data). */
  levels(side: "bid" | "ask", depth = 50) {
    if (this.state !== "live") return [];
    return [...(side === "bid" ? this.bids : this.asks)].map(([p, s]) => ({ price: D(p), size: s })).sort((a, b) => (side === "bid" ? b.price.cmp(a.price) : a.price.cmp(b.price))).slice(0, depth);
  }
  mid(): Decimal | null { const b = this.bestBid(), a = this.bestAsk(); return this.state === "live" && b && a ? b.price.add(a.price).div("2") : null; }
  spreadBps(): number | null { const b = this.bestBid(), a = this.bestAsk(), m = this.mid(); return m && b && a ? a.price.sub(b.price).div(m).toNumber() * 1e4 : null; }
  /** Quote-notional resting within `bps` of mid on each side. */
  depthWithinBps(bps: number) {
    const m = this.mid(); if (!m) return null; const mm = m.toNumber();
    let bid = Decimal.zero, ask = Decimal.zero;
    for (const l of this.levels("bid", 1e9)) if (l.price.toNumber() >= mm * (1 - bps / 1e4)) bid = bid.add(l.price.mul(l.size));
    for (const l of this.levels("ask", 1e9)) if (l.price.toNumber() <= mm * (1 + bps / 1e4)) ask = ask.add(l.price.mul(l.size));
    return { bid, ask };
  }
  /** (bid-ask)/(bid+ask); null if denominator not positive. */
  imbalance(bps: number): number | null {
    const d = this.depthWithinBps(bps); if (!d) return null; const t = d.bid.add(d.ask); return t.sign() > 0 ? d.bid.sub(d.ask).div(t).toNumber() : null;
  }
  /** Walk the book to buy/sell `baseSize`. Returns avg price, filled size and unfilled remainder (no fabricated liquidity). */
  walk(side: "buy" | "sell", baseSize: Decimal) {
    const lv = this.levels(side === "buy" ? "ask" : "bid", 1e9); let rem = baseSize, cost = Decimal.zero;
    for (const l of lv) { if (rem.isZero()) break; const take = rem.lt(l.size) ? rem : l.size; cost = cost.add(take.mul(l.price)); rem = rem.sub(take); }
    const filled = baseSize.sub(rem);
    return { filled, remaining: rem, notional: cost, avgPrice: filled.isZero() ? null : cost.div(filled, 12) };
  }
}
const top = (m: Map<string, Decimal>, high: boolean) => {
  let bp: Decimal | null = null, bs: Decimal | null = null;
  for (const [p, s] of m) { const d = D(p); if (!bp || (high ? d.gt(bp) : d.lt(bp))) { bp = d; bs = s; } }
  return bp ? { price: bp, size: bs! } : null;
};

/** Time x price grid of average resting quote-notional (bounded ring of columns). Displayed liquidity only; not intent.
 *  cell value = (sum over snapshots in the column of notional resting in that price bucket) / (snapshots in column). */
export class LiquidityGrid {
  readonly cols: { t: number; snapshots: number; cells: Map<number, number> }[] = [];
  constructor(readonly priceStep: number, readonly colMs: number, readonly maxCols = 600) {}
  sample(book: OrderBook, t: number, rangeBps = 100): boolean {
    if (book.state !== "live") return false; // invalid/stale book is never sampled
    const m = book.mid()!.toNumber();
    const start = Math.floor(t / this.colMs) * this.colMs;
    let col = this.cols[this.cols.length - 1];
    if (col && start < col.t) return false; // no writing into the past: replay stays causal
    if (!col || col.t !== start) { col = { t: start, snapshots: 0, cells: new Map() }; this.cols.push(col); if (this.cols.length > this.maxCols) this.cols.shift(); }
    col.snapshots++;
    for (const side of ["bid", "ask"] as const) for (const l of book.levels(side, 1e9)) {
      const p = l.price.toNumber(); if (Math.abs(p - m) / m * 1e4 > rangeBps) continue;
      const k = Math.floor(p / this.priceStep);
      col.cells.set(k, (col.cells.get(k) ?? 0) + p * l.size.toNumber());
    }
    return true;
  }
  value(colIdx: number, priceBucket: number): number | null {
    const c = this.cols[colIdx]; if (!c || c.snapshots === 0) return null;
    const v = c.cells.get(priceBucket); return v === undefined ? 0 : v / c.snapshots;
  }
  /** Dense export for rendering/API: rows are price buckets low->high. */
  export() {
    const keys = new Set<number>(); for (const c of this.cols) for (const k of c.cells.keys()) keys.add(k);
    if (!keys.size) return { priceStep: this.priceStep, colMs: this.colMs, times: [] as number[], minBucket: 0, rows: 0, z: [] as number[][] };
    const lo = Math.min(...keys), hi = Math.max(...keys);
    const z = this.cols.map((_, i) => { const col: number[] = []; for (let b = lo; b <= hi; b++) col.push(this.value(i, b) ?? 0); return col; });
    return { priceStep: this.priceStep, colMs: this.colMs, times: this.cols.map(c => c.t), minBucket: lo, rows: hi - lo + 1, z };
  }
}
