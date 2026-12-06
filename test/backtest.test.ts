import test from "node:test"; import assert from "node:assert/strict";
import { backtest, buyHold, smaCross } from "../src/analytics/backtest.ts";
import type { Bar } from "../src/adapters/history.ts";
const bar = (i: number, o: number, c: number): Bar => ({ t: i * 36e5, o, h: Math.max(o, c), l: Math.min(o, c), c, v: 1 });
const zero = { feeBps: 0, slippageBps: 0 };

test("signal at close of bar i fills at OPEN of bar i+1 (no same-bar fill)", () => {
  // bar1 closes high, but opens at 100; strategy buys when bar close > 105
  const bars = [bar(0, 100, 100), bar(1, 100, 110), bar(2, 100, 120), bar(3, 120, 120)];
  const r = backtest(bars, (b, i) => (b[i]!.c > 105 ? 1 : 0), zero);
  assert.equal(r.trades[0]!.entryPx, 100); // next open, not 110 close
});
test("zero-cost buy&hold equals price ratio; costs strictly reduce return", () => {
  const bars = [bar(0, 100, 100), bar(1, 100, 110), bar(2, 110, 121)];
  assert.ok(Math.abs(buyHold(bars, zero).netReturn - 0.21) < 1e-12);
  const costly = buyHold(bars, { feeBps: 10, slippageBps: 5 }).netReturn;
  assert.ok(costly < 0.21 && costly > 0.19);
});
test("fee+slippage math on single round trip", () => {
  const bars = [bar(0, 100, 100), bar(1, 100, 100), bar(2, 100, 100)];
  const r = buyHold(bars, { feeBps: 10, slippageBps: 10 });
  const expect = (1 - 0.001) * ((100 * 0.999) / (100 * 1.001)) * (1 - 0.001) - 1;
  assert.ok(Math.abs(r.netReturn - expect) < 1e-12, `${r.netReturn} vs ${expect}`);
});
test("strategy never sees future bars (causality): truncating the future does not change earlier signals", () => {
  const bars = Array.from({ length: 80 }, (_, i) => bar(i, 100 + Math.sin(i / 5) * 10, 100 + Math.sin((i + 1) / 5) * 10));
  const s = smaCross(3, 8);
  const full = bars.map((_, i) => s(bars, i)), cut = bars.slice(0, 50).map((_, i) => s(bars.slice(0, 50), i));
  assert.deepEqual(full.slice(0, 50), cut);
});
test("flat strategy = cash, zero trades", () => {
  const r = backtest([bar(0, 1, 1), bar(1, 2, 2), bar(2, 3, 3)], () => 0, { feeBps: 10, slippageBps: 5 });
  assert.equal(r.netReturn, 0); assert.equal(r.nTrades, 0);
});
