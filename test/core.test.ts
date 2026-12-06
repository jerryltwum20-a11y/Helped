import test from "node:test"; import assert from "node:assert/strict";
import { D } from "../src/core/decimal.ts";
import { EventSink, validateTrade, type EventEnvelope, type TradePayload } from "../src/core/envelope.ts";
import { CandleBuilder } from "../src/market/candles.ts";
import { OrderBook, LiquidityGrid } from "../src/market/orderbook.ts";
import { Footprint, diagonalImbalances } from "../src/market/footprint.ts";
import { sma, ema, rsi } from "../src/market/indicators.ts";

const tr = (id: string, t: number, price: string, size: string, side: TradePayload["side"] = "buy", venue = "v"): EventEnvelope<TradePayload> => ({
  event_id: `${venue}${id}`, schema_version: 1, event_type: "trade", source_id: "s", venue_id: venue, instrument_id: "i", event_time: t, received_at: t, available_at: t,
  sequence: 0, quality: "ok", payload: { trade_id: id, price, size, side, side_method: "provider" }, provenance: { provider_version: "t" } });

test("decimal: exact 0.1+0.2, division, floorTo", () => {
  assert.equal(D("0.1").add("0.2").toString(), "0.3"); assert.equal(D("1").div("3", 4).toString(), "0.3333");
  assert.equal(D("100.07").floorTo("0.05").toString(), "100.05"); assert.throws(() => D("1").div("0")); assert.throws(() => D("abc"));
});
test("sink: dedupes and quarantines malformed", () => {
  const s = new EventSink(); const e = tr("1", 1000, "10", "1");
  assert.ok(s.ingest(e, validateTrade)); assert.ok(!s.ingest(e, validateTrade)); assert.equal(s.duplicates, 1);
  assert.ok(!s.ingest(tr("2", 1000, "-5", "1"), validateTrade)); assert.ok(!s.ingest({ ...tr("3", 1000, "1", "1"), available_at: 1 } as any, validateTrade)); assert.equal(s.quarantine.length, 2);
});
test("candles: UTC buckets, late trade fix, no_trade vs missing_feed, no forward fill", () => {
  const c = new CandleBuilder("1m"); const m = 60_000;
  c.addTrade(tr("a", 10_000, "100", "1")); c.addTrade(tr("b", 50_000, "102", "2")); c.addTrade(tr("z", 5 * m + 1, "90", "1"));
  c.addTrade(tr("late", 5_000, "99", "1")); // late, earlier than open
  assert.ok(!c.addTrade(tr("late", 5_000, "99", "1"))); // duplicate
  c.markFeedGap(3 * m, 4 * m);
  const [b0, b1, b2, b3] = c.range(0, 4 * m + 1);
  assert.deepEqual([b0!.open, b0!.high, b0!.low, b0!.close, b0!.volume, b0!.trades, b0!.status], ["99", "102", "99", "102", "4", 3, "complete"]);
  assert.equal(b1!.status, "no_trade"); assert.equal(b1!.open, ""); assert.equal(b3!.status, "missing_feed"); assert.equal(b2!.status, "no_trade");
});
test("book: gap invalidates, buffered deltas replay after resnapshot, crossed detected", () => {
  const b = new OrderBook("v", "i"); b.applySnapshot(10, [{ price: "99", size: "2" }], [{ price: "101", size: "3" }], 1);
  assert.ok(b.applyDelta({ seq: 11, bids: [{ price: "99.5", size: "1" }], asks: [] }, 2));
  assert.ok(!b.applyDelta({ seq: 13, bids: [], asks: [] }, 3)); assert.equal(b.state, "invalid"); assert.deepEqual(b.levels("bid"), []);
  b.applyDelta({ seq: 14, bids: [{ price: "98", size: "1" }], asks: [] }, 4);
  b.applySnapshot(12, [{ price: "99", size: "2" }], [{ price: "101", size: "3" }], 5); // buffered 13,14 are contiguous after 12 -> replayed
  assert.equal(b.state, "live"); assert.equal(b.lastSeq, 14); assert.equal(b.levels("bid").length, 2);
  const g2 = new OrderBook("v", "i"); g2.applySnapshot(1, [{ price: "9", size: "1" }], [{ price: "11", size: "1" }], 1);
  g2.applyDelta({ seq: 5, bids: [], asks: [] }, 2); g2.applySnapshot(2, [{ price: "9", size: "1" }], [{ price: "11", size: "1" }], 3); // 5 not contiguous with 2
  assert.equal(g2.state, "invalid");
  const c = new OrderBook("v", "i"); c.applySnapshot(1, [{ price: "99", size: "1" }], [{ price: "101", size: "1" }], 1);
  c.applyDelta({ seq: 2, bids: [], asks: [{ price: "98", size: "1" }] }, 2); assert.equal(c.invalidReason, "crossed book");
});
test("book: imbalance, walk with insufficient depth never fabricates liquidity, grid skips invalid book", () => {
  const b = new OrderBook("v", "i"); b.applySnapshot(1, [{ price: "99", size: "3" }], [{ price: "101", size: "1" }, { price: "102", size: "1" }], 1);
  assert.ok(Math.abs(b.imbalance(500)! - (297 - 203) / (297 + 203)) < 1e-12);
  const w = b.walk("buy", D("5")); assert.equal(w.filled.toString(), "2"); assert.equal(w.remaining.toString(), "3"); assert.equal(w.avgPrice!.toString(), "101.5");
  const g = new LiquidityGrid(1, 1000); assert.ok(g.sample(b, 1000)); assert.ok(!g.sample(b, 500)); // no past writes
  b.applyDelta({ seq: 9, bids: [], asks: [] }, 2); assert.ok(!g.sample(b, 2000));
});
test("footprint: hand-calculated delta, POC, CVD, unknown excluded from delta, no double count", () => {
  const f = new Footprint("1m", "1"); const T = (id: string, p: string, s: string, side: TradePayload["side"], t = 1000) => f.add(tr(id, t, p, s, side));
  T("1", "100.4", "3", "buy"); T("2", "100.9", "1", "sell"); T("3", "101.1", "2", "buy"); T("4", "101.5", "5", "unknown"); assert.ok(!T("1", "100.4", "3", "buy"));
  const bar = f.bar(0)!;
  assert.equal(bar.delta.toString(), "4"); assert.equal(bar.unknownVol.toString(), "5"); assert.equal(bar.volume.toString(), "11");
  assert.equal(bar.poc!.toString(), "101"); // 101 level = 2+5=7 vs 100 level = 4
  T("5", "100", "1", "sell", 61_000); assert.deepEqual(f.cvd().map(x => x.cvd.toString()), ["4", "3"]);
  assert.ok(Math.abs(f.sideCoverage()! - 7 / 12) < 1e-6);
});
test("diagonal imbalance with zero denominator", () => {
  const f = new Footprint("1m", "1"); f.add(tr("1", 1, "100", "1", "sell")); f.add(tr("2", 1, "101", "4", "buy"));
  const im = diagonalImbalances(f.bar(0)!.levels, "1", 3, "1"); assert.ok(im.some(x => x.price === "101" && x.side === "buy"));
});
test("indicators: hand vectors", () => {
  assert.deepEqual(sma([1, 2, 3, 4], 2).slice(1), [1.5, 2.5, 3.5]);
  assert.deepEqual(ema([1, 2, 3, 4], 2).slice(1), [1.5, 2.5 + 0 * 1, 3.5].map((_, i) => [1.5, 2.5, 3.5][i]));
  assert.equal(rsi([1, 2, 3, 4, 5], 2)[4], 100); assert.equal(rsi([5, 4, 3, 2, 1], 2)[4], 0);
});
