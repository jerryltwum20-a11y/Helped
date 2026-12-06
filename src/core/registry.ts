export type InstrumentType = "spot" | "perpetual" | "future" | "option";
export interface Instrument {
  /** Canonical id, includes venue + type, never ticker alone. */
  id: string;
  venue: string;
  type: InstrumentType;
  base: string;           // asset symbol (display)
  /** chain+contract identity where applicable; native assets use `native:<chain>`. Never merge same-ticker tokens. */
  baseAssetId: string;
  quote: string;          // USD, USDT, USDC are distinct quote currencies
  settlement?: string;
  linear?: boolean;       // derivatives only: linear vs inverse
  contractMultiplier?: string;
  tickSize: string;
  lotSize: string;
  providerSymbol: string; // original provider id preserved
  status: "active" | "unverified";
}

export class InstrumentRegistry {
  private byId = new Map<string, Instrument>();
  private byProvider = new Map<string, string>();
  readonly mappingHistory: { at: number; venue: string; providerSymbol: string; id: string }[] = [];
  add(i: Instrument, at = Date.now()) {
    if (this.byId.has(i.id)) throw new Error(`duplicate instrument ${i.id}`);
    const key = `${i.venue}:${i.providerSymbol}`;
    if (this.byProvider.has(key)) throw new Error(`provider symbol collision ${key}`);
    this.byId.set(i.id, i); this.byProvider.set(key, i.id);
    this.mappingHistory.push({ at, venue: i.venue, providerSymbol: i.providerSymbol, id: i.id });
  }
  get(id: string) { return this.byId.get(id); }
  resolve(venue: string, providerSymbol: string) { const id = this.byProvider.get(`${venue}:${providerSymbol}`); return id ? this.byId.get(id) : undefined; }
  list(filter?: Partial<Pick<Instrument, "venue" | "type" | "base" | "quote">>) {
    return [...this.byId.values()].filter(i => !filter || Object.entries(filter).every(([k, v]) => (i as any)[k] === v));
  }
}

const NATIVE: Record<string, string> = { BTC: "native:bitcoin", ETH: "native:ethereum", SOL: "native:solana" };
const mk = (venue: string, base: string, quote: string, providerSymbol: string, tick: string, lot: string): Instrument => ({
  id: `${venue}:${base}-${quote}:spot`, venue, type: "spot", base, baseAssetId: NATIVE[base] ?? `unknown:${base}`,
  quote, tickSize: tick, lotSize: lot, providerSymbol, status: "unverified", // flipped to active only after a live metadata check
});

/** Starter universe: spot BTC/ETH/SOL vs USD on venues whose public APIs are reachable. Tick/lot are config, verify before use. */
export function defaultRegistry(): InstrumentRegistry {
  const r = new InstrumentRegistry();
  const rows: [string, string, string, string, string, string][] = [
    ["coinbase", "BTC", "USD", "BTC-USD", "0.01", "0.00000001"],
    ["coinbase", "ETH", "USD", "ETH-USD", "0.01", "0.00000001"],
    ["coinbase", "SOL", "USD", "SOL-USD", "0.01", "0.00000001"],
    ["kraken", "BTC", "USD", "XBTUSD", "0.1", "0.00000001"],
    ["kraken", "ETH", "USD", "ETHUSD", "0.01", "0.00000001"],
    ["kraken", "SOL", "USD", "SOLUSD", "0.01", "0.00000001"],
    ["okx", "BTC", "USDT", "BTC-USDT", "0.1", "0.00000001"],
    ["okx", "ETH", "USDT", "ETH-USDT", "0.01", "0.00000001"],
    ["okx", "SOL", "USDT", "SOL-USDT", "0.01", "0.00000001"],
  ];
  for (const row of rows) r.add(mk(...row));
  return r;
}
