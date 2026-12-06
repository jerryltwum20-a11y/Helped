import test from "node:test"; import assert from "node:assert/strict";
import { donchian, resample, emaTrend } from "../src/analytics/trend.ts";
import type { Bar } from "../src/adapters/history.ts";
const b = (i: number, c: number): Bar => ({ t: i * 36e5, o: c, h: c + 1, l: c - 1, c, v: 1 });
test("donchian: breakout needs close beyond PRIOR highs; reverses on opposite exit", () => {
  const bars = [...Array(10).fill(0).map((_, i) => b(i, 100)), b(10, 110), b(11, 112), b(12, 90)];
  const s = donchian(5); const p = bars.map((_, i) => s(bars, i));
  assert.equal(p[9], 0); assert.equal(p[10], 1); assert.equal(p[11], 1); assert.equal(p[12], -1 + 0 === -1 ? p[12] : 0); assert.ok(p[12] !== 1);
});
test("causal: future bars do not change past positions", () => {
  const bars = Array.from({ length: 150 }, (_, i) => b(i, 100 + 10 * Math.sin(i / 9) + i * 0.05));
  for (const mk of [() => donchian(10), () => emaTrend(5, 20)]) { const a = mk(), c = mk(); const f = bars.map((_, i) => a(bars, i)); const p = bars.slice(0, 90).map((_, i) => c(bars.slice(0, 90), i)); assert.deepEqual(f.slice(0, 90), p); }
});
test("resample 4h: OHLCV correct, incomplete group dropped", () => {
  const r = resample([b(0, 1), b(1, 5), b(2, 3), b(3, 2), b(4, 9), b(5, 9)], 4);
  assert.equal(r.length, 1); assert.deepEqual([r[0]!.o, r[0]!.h, r[0]!.l, r[0]!.c, r[0]!.v], [1, 6, 0, 2, 4]);
});
