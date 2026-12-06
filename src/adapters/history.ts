/** Read-only public candle fetchers (no credentials). Official exchange candles, UTC ms. */
export interface Bar { t: number; o: number; h: number; l: number; c: number; v: number }
const GRAN: Record<string, number> = { "5m": 300, "15m": 900, "1h": 3600, "6h": 21600, "1d": 86400 };
const KR: Record<string, number> = { "5m": 5, "15m": 15, "1h": 60, "4h": 240, "1d": 1440 };

async function j(url: string): Promise<any> {
  const r = await fetch(url, { headers: { "User-Agent": "axon-research/0.1" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
  return r.json();
}
/** Coinbase Exchange: max 300 candles/request, rows [time(s), low, high, open, close, volume] newest first. */
export async function coinbaseBars(product: string, tf: keyof typeof GRAN, count: number, endMs = Date.now()): Promise<Bar[]> {
  const g = GRAN[tf]!; const out = new Map<number, Bar>(); let end = Math.floor(endMs / 1000);
  while (out.size < count) {
    const start = end - g * 300;
    const rows: number[][] = await j(`https://api.exchange.coinbase.com/products/${product}/candles?granularity=${g}&start=${new Date(start * 1000).toISOString()}&end=${new Date(end * 1000).toISOString()}`);
    if (!rows.length) break;
    for (const [t, l, h, o, c, v] of rows as [number, number, number, number, number, number][]) out.set(t * 1000, { t: t * 1000, o, h, l, c, v });
    end = start; await new Promise(r => setTimeout(r, 150)); // polite rate limit
  }
  return [...out.values()].sort((a, b) => a.t - b.t).slice(-count);
}
/** Kraken OHLC: up to 720 most recent candles; last row is the still-forming bar and is dropped. */
export async function krakenBars(pair: string, tf: keyof typeof KR): Promise<Bar[]> {
  const d = await j(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${KR[tf]}`);
  if (d.error?.length) throw new Error(`kraken: ${d.error.join(",")}`);
  const key = Object.keys(d.result).find(k => k !== "last")!;
  const rows: any[][] = d.result[key];
  return rows.slice(0, -1).map(r => ({ t: r[0] * 1000, o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[6] }));
}
/** Drop the in-progress bar for venues that return it. */
export const closedOnly = (b: Bar[], tfMs: number, now = Date.now()) => b.filter(x => x.t + tfMs <= now);

import { OrderBook } from "../market/orderbook.ts";
/** Public REST L2 snapshot (aggregated, top ~50/side). No timestamp from provider: quote time = local fetch completion; documented limitation. */
export async function coinbaseBook(product: string): Promise<OrderBook | null> {
  try {
    const d = await j(`https://api.exchange.coinbase.com/products/${product}/book?level=2`);
    const map = (r: any[][]) => r.map(x => ({ price: String(x[0]), size: String(x[1]) }));
    const b = new OrderBook("coinbase", product); b.applySnapshot(Number(d.sequence), map(d.bids), map(d.asks), Date.now());
    return b.state === "live" ? b : null;
  } catch { return null; }
}
