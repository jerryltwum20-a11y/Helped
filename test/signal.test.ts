import test from "node:test"; import assert from "node:assert/strict";
import { dailyAction } from "../src/analytics/signal.ts";
import type { Bar } from "../src/adapters/history.ts";
const D = 864e5, mk = (n: number, f: (i: number) => number): Bar[] => Array.from({ length: n }, (_, i) => ({ t: i * D, o: f(i), h: f(i) + 1, l: f(i) - 1, c: f(i), v: 1 }));
test("uptrend -> long, downtrend -> short, never uses a forming bar, short history fails closed", () => {
  const up = mk(120, i => 100 + i), dn = mk(120, i => 300 - i), after = 121 * D;
  assert.equal(dailyAction(up, after)!.action, "long"); assert.equal(dailyAction(dn, after)!.action, "short");
  assert.equal(dailyAction(up, up.at(-1)!.t + D / 2), null);      // last bar still forming
  assert.equal(dailyAction(mk(30, i => i), 31 * D), null);         // too little history
});
test("signal is identical when future bars are appended then ignored (causality)", () => {
  const b = mk(200, i => 100 + 20 * Math.sin(i / 11)); const a = dailyAction(b.slice(0, 150), 151 * D)!, c = dailyAction(b.slice(0, 150), 999 * D)!;
  assert.equal(a.action, c.action);
});
