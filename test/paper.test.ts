import test from "node:test"; import assert from "node:assert/strict";
import { D } from "../src/core/decimal.ts";
import { OrderBook } from "../src/market/orderbook.ts";
import { PaperEngine } from "../src/paper/engine.ts";
import { DEFAULT_POLICY, riskCheck, type OrderIntent, type RiskPolicy } from "../src/paper/risk.ts";

const NOW = 1_000_000;
const POLICY: RiskPolicy = { ...DEFAULT_POLICY, version: 1, approvedStrategies: ["ema"], allowShort: true, maxSpreadBps: 500, maxOrderNotional: "5000", maxPositionNotional: "5000", maxPortfolioNotional: "9000", cooldownMs: 0 };
const mkBook = (bid = "99", ask = "101", at = NOW, bidSz = "10", askSz = "10") => { const b = new OrderBook("coinbase", "BTC"); b.applySnapshot(1, [{ price: bid, size: bidSz }, { price: String(+bid - 1), size: "10" }], [{ price: ask, size: askSz }, { price: String(+ask + 1), size: "10" }], at); return b; };
const intent = (id: string, side: "buy" | "sell", size: string, over: Partial<OrderIntent> = {}): OrderIntent => ({ clientOrderId: id, instrumentId: "BTC", side, size, mode: "paper", createdAt: NOW, signal: { id: "s" + id, strategyId: "ema", origin: "strategy", createdAt: NOW - 1000, expiresAt: NOW + 60_000 }, ...over });
const eng = (pol = POLICY, fee = 10) => new PaperEngine(pol, "10000", fee);

test("buy fills by walking the ask book; fee, cash, position are exact", () => {
  const e = eng(), o = e.submit(intent("a", "buy", "3"), mkBook(), NOW);
  assert.equal(o.state, "filled"); assert.equal(o.fills[0]!.price, "101"); assert.equal(o.fills[0]!.fee, "0.303"); // 303 * 10bps
  assert.equal(e.acct.cash.toString(), "9696.697"); assert.equal(e.position("BTC").toString(), "3");
  assert.deepEqual(o.risk.reasons, []);
});
test("idempotent: same clientOrderId never creates a second order or fill", () => {
  const e = eng(), b = mkBook(); const o1 = e.submit(intent("a", "buy", "1"), b, NOW), j = e.journal.length, o2 = e.submit(intent("a", "buy", "1"), b, NOW + 5);
  assert.strictEqual(o1, o2); assert.equal(e.journal.length, j); assert.equal(e.position("BTC").toString(), "1");
});
test("partial fill when depth is insufficient: remainder cancelled, liquidity never fabricated", () => {
  const e = new PaperEngine({ ...POLICY, maxOrderNotional: "100000", maxPositionNotional: "100000", maxPortfolioNotional: "100000" }, "100000", 0);
  const o = e.submit(intent("p", "buy", "25"), mkBook(), NOW); // depth: 10@101 + 10@102 = 20
  assert.equal(o.state, "cancelled"); assert.equal(o.filled, "20"); assert.match(o.reason!, /unfilled/); assert.equal(e.position("BTC").toString(), "20");
  assert.equal(e.acct.cash.toString(), (100000 - (10 * 101 + 10 * 102)).toString());
});
test("short, partial cover, flip: hand-calculated realized P&L", () => {
  const e = eng(POLICY, 0); // zero fee for clean arithmetic
  e.submit(intent("s1", "sell", "2"), mkBook("100", "102"), NOW); // short 2 @100
  assert.equal(e.position("BTC").toString(), "-2");
  e.submit(intent("c1", "buy", "1", { createdAt: NOW + 1, signal: { id: "x", strategyId: "ema", origin: "strategy", createdAt: NOW, expiresAt: NOW + 60_000 } }), mkBook("89", "90", NOW + 1), NOW + 1); // cover 1 @90 => +10
  assert.equal(e.acct.realized.toString(), "10"); assert.equal(e.position("BTC").toString(), "-1");
  e.submit(intent("f1", "buy", "3", { createdAt: NOW + 2 }), mkBook("79", "80", NOW + 2), NOW + 2); // buy 3 @80: cover 1 (+20) then long 2 @80
  assert.equal(e.acct.realized.toString(), "30"); assert.equal(e.position("BTC").toString(), "2");
  const marks = new Map([["BTC", D("85")]]); // equity = start + realized + unrealized = 10000 + 30 + 2*(85-80)
  assert.equal(e.equity(marks).toString(), "10040");
});
test("fees reduce realized P&L and equity exactly once", () => {
  const e = eng(POLICY, 10); e.submit(intent("a", "buy", "1"), mkBook("100", "100.5"), NOW); e.submit(intent("b", "sell", "1", { createdAt: NOW + 1 }), mkBook("100", "100.5", NOW + 1), NOW + 1);
  // buy @100.5 sell @100: price loss .5, fees .1005 + .1 = .2005
  assert.equal(e.position("BTC").toString(), "0"); assert.equal(e.acct.realized.toString(), "-0.7005"); assert.equal(e.acct.cash.toString(), "9999.2995");
});

const base = (o: Partial<Parameters<typeof riskCheck>[2]> = {}) => ({ now: NOW, quote: { bid: "99", ask: "101", at: NOW, bookValid: true }, positionSize: D("0"), portfolioNotional: D("0"), openOrders: 0, dailyPnl: D("0"), lastOrderAt: null as number | null, killSwitch: false, seenClientIds: new Set<string>(), ...o });
const rejects = (i: OrderIntent, ctx: ReturnType<typeof base>, re: RegExp, pol = POLICY) => { const d = riskCheck(pol, i, ctx); assert.ok(!d.approved && d.reasons.some(r => re.test(r)), `${re} not in ${JSON.stringify(d.reasons)}`); };
test("risk gate rejects every unsafe case (fail closed)", () => {
  const i = intent("r", "buy", "1");
  assert.ok(riskCheck(POLICY, i, base()).approved);
  rejects({ ...i, mode: "live" }, base(), /mode 'live'/);
  rejects(i, base({ killSwitch: true }), /kill switch/);
  rejects(i, base({ seenClientIds: new Set(["r"]) }), /duplicate/);
  rejects({ ...i, signal: { ...i.signal, origin: "llm" } }, base(), /origin 'llm'/);
  rejects({ ...i, signal: { ...i.signal, origin: "external" } }, base(), /origin 'external'/);
  rejects({ ...i, signal: { ...i.signal, strategyId: "rogue" } }, base(), /not approved/);
  rejects({ ...i, signal: { ...i.signal, expiresAt: NOW } }, base(), /expired/);
  rejects({ ...i, signal: { ...i.signal, expiresAt: NOW + 10 ** 9 } }, base(), /ttl/);
  rejects(i, base({ quote: null }), /no quote/);
  rejects(i, base({ quote: { bid: "99", ask: "101", at: NOW - 10_000, bookValid: true } }), /stale/);
  rejects(i, base({ quote: { bid: "99", ask: "101", at: NOW, bookValid: false } }), /book invalid/);
  rejects(i, base({ quote: { bid: "90", ask: "110", at: NOW, bookValid: true } }), /spread/);
  rejects(intent("big", "buy", "100"), base(), /order notional/);
  rejects(i, base({ positionSize: D("49.5") }), /position notional/);
  rejects(i, base({ portfolioNotional: D("9000") }), /portfolio notional/);
  rejects(i, base({ openOrders: 5 }), /open orders/);
  rejects(i, base({ dailyPnl: D("-200") }), /daily loss/);
  rejects(i, base({ lastOrderAt: NOW - 1 }), /cooldown/, { ...POLICY, cooldownMs: 10_000 });
  rejects(intent("z", "buy", "0"), base(), /positive/); rejects(intent("n", "buy", "abc"), base(), /invalid/);
  rejects(intent("sh", "sell", "1"), base(), /shorting/, { ...POLICY, allowShort: false });
  assert.ok(!riskCheck(DEFAULT_POLICY, i, base()).approved, "default policy has no approved strategies");
});
test("engine: rejected order leaves no position and cash untouched; stale/invalid book rejected", () => {
  const e = eng(); const o = e.submit(intent("x", "buy", "1", { mode: "live" }), mkBook(), NOW);
  assert.equal(o.state, "rejected"); assert.equal(e.acct.cash.toString(), "10000"); assert.equal(e.position("BTC").toString(), "0");
  const bad = mkBook(); bad.applyDelta({ seq: 9, bids: [], asks: [] }, NOW); // gap -> invalid
  assert.equal(e.submit(intent("y", "buy", "1"), bad, NOW).state, "rejected");
  assert.equal(e.submit(intent("w", "buy", "1"), mkBook("99", "101", NOW - 99_999), NOW).state, "rejected");
});
test("kill switch blocks new orders and survives restart", () => {
  const e = eng(); e.submit(intent("a", "buy", "1"), mkBook(), NOW); e.setKill(true, "operator", NOW);
  const o = e.submit(intent("b", "buy", "1", { createdAt: NOW + 1 }), mkBook("99", "101", NOW + 1), NOW + 1);
  assert.equal(o.state, "rejected"); assert.match(o.reason!, /kill switch/); assert.equal(e.position("BTC").toString(), "1"); // open exposure is surfaced, not auto-flattened
  const r = PaperEngine.recover(POLICY, e.journal); assert.equal(r.killSwitch, true);
});
test("journal replay reproduces identical state; illegal transition throws; policy needs operator + version bump", () => {
  const e = eng(); e.submit(intent("a", "buy", "2"), mkBook(), NOW); e.submit(intent("b", "sell", "5", { createdAt: NOW + 1 }), mkBook("99", "101", NOW + 1), NOW + 1);
  const r = PaperEngine.recover(POLICY, e.journal);
  assert.equal(r.acct.cash.toString(), e.acct.cash.toString()); assert.equal(r.position("BTC").toString(), e.position("BTC").toString());
  assert.deepEqual([...r.orders.values()].map(o => [o.clientOrderId, o.state, o.filled]), [...e.orders.values()].map(o => [o.clientOrderId, o.state, o.filled]));
  assert.deepEqual([...r.lastOrderAt], [...e.lastOrderAt]);
  assert.throws(() => PaperEngine.recover(POLICY, [...e.journal, { k: "state", id: "a", to: "acked" }]), /illegal transition/);
  assert.throws(() => e.updatePolicy({ ...POLICY, version: 2 }, false), /unauthorized/); assert.throws(() => e.updatePolicy({ ...POLICY, version: 1 }, true), /increase/);
  e.updatePolicy({ ...POLICY, version: 2 }, true);
});

test("cooldown throttles new/increasing exposure but never blocks an exit that reduces it", () => {
  const pol = { ...POLICY, cooldownMs: 10_000 };
  rejects(intent("inc", "buy", "1"), base({ lastOrderAt: NOW - 1, positionSize: D("1") }), /cooldown/, pol);
  assert.ok(riskCheck(pol, intent("exit", "sell", "1"), base({ lastOrderAt: NOW - 1, positionSize: D("1") })).approved);
  rejects(intent("flip", "sell", "3"), base({ lastOrderAt: NOW - 1, positionSize: D("1") }), /cooldown/, pol); // flip increases |pos| from 1 to 2
});

test("cooldown is per instrument: trading BTC does not block ETH", () => {
  const pol = { ...POLICY, cooldownMs: 10_000 }, e = new PaperEngine(pol, "10000", 0);
  e.submit(intent("b", "buy", "1"), mkBook(), NOW);
  const eth = e.submit(intent("e", "buy", "1", { instrumentId: "ETH" }), mkBook(), NOW); assert.equal(eth.state, "filled");
  assert.equal(e.submit(intent("b2", "buy", "1", { createdAt: NOW + 1 }), mkBook("99", "101", NOW + 1), NOW + 1).state, "rejected"); // same instrument still throttled
});
