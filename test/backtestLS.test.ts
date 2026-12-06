import test from "node:test"; import assert from "node:assert/strict";
import { backtestLS, propSim } from "../src/analytics/backtestLS.ts";
import type { Bar } from "../src/adapters/history.ts";
const bar = (i: number, o: number, c: number): Bar => ({ t: i * 36e5, o, h: Math.max(o, c), l: Math.min(o, c), c, v: 1 });
const bars = [bar(0, 100, 100), bar(1, 100, 100), bar(2, 90, 90), bar(3, 90, 90)];
const sig = (side: 1 | -1) => (_: Bar[], i: number) => (i === 0 ? side : i === 1 ? side : 0) as 1 | -1 | 0;
test("short profits when price falls: hand calc alloc .5, fee 10bps, no slip", () => {
  const r = backtestLS(bars, sig(-1), { feeBps: 10, slippageBps: 0 }, 0.5);
  // enter 100 (bar1 open), exit at bar2 open 90: r=+10%; eq = 1+.5*.1-2*.5*.001 = 1.049
  assert.ok(Math.abs(r.netReturn - 0.049) < 1e-12, String(r.netReturn)); assert.equal(r.trades[0]!.side, -1);
});
test("long loses when price falls; same costs", () => {
  const r = backtestLS(bars, sig(1), { feeBps: 10, slippageBps: 0 }, 0.5);
  assert.ok(Math.abs(r.netReturn - (1 + 0.5 * -0.1 - 0.001) + 1 - 1) < 1e-12 || Math.abs(r.netReturn - (-0.05 - 0.001)) < 1e-12, String(r.netReturn));
});
test("propSim: steady loser busts on max DD; flat curve times out; winner passes", () => {
  const t = Array.from({ length: 24 * 40 }, (_, i) => i * 36e5), R = { targetPct: 0.08, dailyLossPct: 0.05, maxDdPct: 0.1, days: 30 };
  assert.ok(propSim(t, t.map((_, i) => 1 - i * 0.0003), R).bust > 0); assert.equal(propSim(t, t.map(() => 1), R).pass, 0);
  assert.ok(propSim(t, t.map((_, i) => 1 + i * 0.0002), R).pass > 0);
  const gap = t.map((_, i) => (i < 30 ? 1 : 0.93)); assert.ok(propSim(t, gap, R).bustReasons.daily > 0); // 7% one-day drop
});
