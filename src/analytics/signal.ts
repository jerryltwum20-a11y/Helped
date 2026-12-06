import type { Bar } from "../adapters/history.ts";
import { emaTrend } from "./trend.ts";

export type Action = "long" | "short" | "flat";
export interface DailySignal { action: Action; barOpen: number; barClose: number; asOf: string; strategy: string; reason: string }
/** Daily EMA fast/slow state on the LAST CLOSED bar. Fails closed (null) if history is too short or the last bar is not closed. */
export function dailyAction(bars: Bar[], now: number, fast = 20, slow = 50, strategy = "axon-ema-20-50"): DailySignal | null {
  const last = bars.at(-1); if (!last || bars.length < slow + 5) return null;
  if (last.t + 864e5 > now) return null;                 // forming bar: never trade on it
  const pos = emaTrend(fast, slow)(bars, bars.length - 1);
  const action: Action = pos === 1 ? "long" : pos === -1 ? "short" : "flat";
  return { action, barOpen: last.t, barClose: last.t + 864e5, asOf: new Date(last.t + 864e5).toISOString(), strategy, reason: `EMA${fast} ${action === "long" ? ">" : action === "short" ? "<" : "="} EMA${slow} on close of ${new Date(last.t).toISOString().slice(0, 10)}` };
}
