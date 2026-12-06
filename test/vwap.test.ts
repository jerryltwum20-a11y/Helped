import test from "node:test"; import assert from "node:assert/strict";
import { sessionVwap, vwapStrategy, currentEntry } from "../src/analytics/vwap.ts";
import type { Bar } from "../src/adapters/history.ts";
const DAY = 864e5, H = 36e5;
const bar = (t: number, o: number, h: number, l: number, c: number, v: number): Bar => ({ t, o, h, l, c, v });

test("sessionVwap hand calc + weighted sd + UTC day reset", () => {
  const b = [bar(0, 0, 10, 10, 10, 1), bar(H, 0, 20, 20, 20, 3), bar(DAY, 0, 50, 50, 50, 5)];
  const v = sessionVwap(b, 1)!; assert.equal(v.vwap, (10 * 1 + 20 * 3) / 4); assert.ok(Math.abs(v.sd - Math.sqrt((100 * 1 + 400 * 3) / 4 - 17.5 ** 2)) < 1e-12);
  assert.equal(sessionVwap(b, 2)!.vwap, 50); assert.equal(sessionVwap(b, 2)!.n, 1); // new session resets
});
test("causal: appending future bars never changes earlier decisions", () => {
  const bars: Bar[] = Array.from({ length: 200 }, (_, i) => { const p = 100 + 5 * Math.sin(i / 4) + (i % 7); return bar(i * 9e5, p, p + 1, p - 1, p + Math.sin(i), 10 + (i % 5)); });
  const s1 = vwapStrategy("reversion", { k: 0.5, minBars: 4, stopPct: 0.02 }), s2 = vwapStrategy("reversion", { k: 0.5, minBars: 4, stopPct: 0.02 });
  const full = bars.map((_, i) => s1(bars, i)); const cut = bars.slice(0, 120); const part = cut.map((_, i) => s2(cut, i));
  assert.deepEqual(full.slice(0, 120), part);
});
test("reversion: enters below lower band on uptick, exits at VWAP, flat at session end", () => {
  const t0 = 0, q = 9e5; const mk = (i: number, c: number) => bar(t0 + i * q, c, c + 0.1, c - 0.1, c, 10);
  const closes = [100, 100.2, 99.8, 100.1, 99.9, 100, 96, 96.5, 97, 99.5, 101, 100];
  const bars = closes.map((c, i) => mk(i, c));
  const s = vwapStrategy("reversion", { k: 1, minBars: 5, stopPct: 0.05 }); const pos = bars.map((_, i) => s(bars, i));
  assert.equal(pos[6], 0); assert.equal(pos[7], 1); // 96 is the knife; 96.5 uptick below band -> long
  assert.equal(pos[pos.length - 1], 0);
});
test("session boundary: never opens on last bar of session, closes position", () => {
  const q = 36e5, bars = Array.from({ length: 48 }, (_, i) => { const c = 100 + (i % 24 < 12 ? -i % 12 : 1); return bar(i * q, c, c + 0.2, c - 0.2, c, 5); });
  const s = vwapStrategy("reversion", { k: 0.5, minBars: 3, stopPct: 0.5 }); const pos = bars.map((_, i) => s(bars, i));
  assert.equal(pos[23], 0); assert.equal(pos[47], 0);
});
test("currentEntry fails closed with too little data", () => {
  assert.equal(currentEntry([bar(0, 1, 1, 1, 1, 1), bar(H, 1, 1, 1, 1, 1)], "reversion", { k: 1, minBars: 8, stopPct: 0.01 }, H, false).status, "UNAVAILABLE");
});
