import { Decimal, D } from "../core/decimal.ts";
import { OrderBook } from "../market/orderbook.ts";
import { riskCheck, type RiskPolicy, type OrderIntent, type RiskDecision } from "./risk.ts";

export type OrderState = "new" | "acked" | "partial" | "filled" | "cancelled" | "rejected";
const NEXT: Record<OrderState, OrderState[]> = { new: ["acked", "rejected"], acked: ["partial", "filled", "cancelled"], partial: ["partial", "filled", "cancelled"], filled: [], cancelled: [], rejected: [] };

export interface Fill { orderId: string; price: string; size: string; fee: string; at: number; method: "book_walk"; slippageBps: number }
export interface Order { clientOrderId: string; intent: OrderIntent; state: OrderState; filled: string; fills: Fill[]; risk: RiskDecision; reason?: string }
/** Append-only journal: the only persisted truth. State is rebuilt by replay after restart. */
export type JournalEntry =
  | { k: "order"; intent: OrderIntent; risk: RiskDecision }
  | { k: "state"; id: string; to: OrderState; reason?: string }
  | { k: "fill"; fill: Fill; side: "buy" | "sell"; instrumentId: string }
  | { k: "kill"; on: boolean; by: string; at: number };

interface Pos { size: Decimal; avg: Decimal } // size signed (short < 0); avg = average entry price
export interface Account { cash: Decimal; fees: Decimal; realized: Decimal }

export class PaperEngine {
  readonly orders = new Map<string, Order>();
  readonly positions = new Map<string, Pos>();
  acct: Account;
  killSwitch = false; readonly lastOrderAt = new Map<string, number>(); // cooldown is per instrument
  readonly journal: JournalEntry[] = [];
  readonly mode = "paper" as const; // no live adapter exists; there is no code path that routes elsewhere
  constructor(private policy: RiskPolicy, startCash = "10000", private feeBps = 10, private latencyMs = 150, journal: JournalEntry[] = []) {
    this.acct = { cash: D(startCash), fees: Decimal.zero, realized: Decimal.zero };
    for (const e of journal) this.apply(e, false);
  }
  /** Policy changes require an operator credential held outside any agent; agents never hold it. */
  updatePolicy(next: RiskPolicy, operatorOk: boolean) { if (!operatorOk) throw new Error("unauthorized policy change"); if (next.version <= this.policy.version) throw new Error("policy version must increase"); this.policy = next; }
  setKill(on: boolean, by: string, at: number) { this.append({ k: "kill", on, by, at }); }

  portfolioNotional(marks: Map<string, Decimal>) { let t = Decimal.zero; for (const [i, p] of this.positions) t = t.add(p.size.abs().mul(marks.get(i) ?? D("0"))); return t; }

  submit(intent: OrderIntent, book: OrderBook, now: number, dailyPnl = Decimal.zero): Order {
    const prior = this.orders.get(intent.clientOrderId);
    if (prior) return prior; // idempotent: same id returns original outcome, never a second order
    const bb = book.bestBid(), ba = book.bestAsk();
    const pos = this.positions.get(intent.instrumentId);
    const mark = book.mid();
    const risk = riskCheck(this.policy, intent, {
      now, quote: bb && ba ? { bid: bb.price.toString(), ask: ba.price.toString(), at: book.lastEventTime, bookValid: book.state === "live" } : null,
      positionSize: pos ? pos.size : Decimal.zero, portfolioNotional: this.portfolioNotional(mark ? new Map([[intent.instrumentId, mark]]) : new Map()),
      openOrders: [...this.orders.values()].filter(o => o.state === "acked" || o.state === "partial").length,
      dailyPnl, lastOrderAt: this.lastOrderAt.get(intent.instrumentId) ?? null, killSwitch: this.killSwitch, seenClientIds: new Set(this.orders.keys()),
    });
    this.append({ k: "order", intent, risk });
    if (!risk.approved) { this.append({ k: "state", id: intent.clientOrderId, to: "rejected", reason: risk.reasons.join("; ") }); return this.orders.get(intent.clientOrderId)!; }
    this.append({ k: "state", id: intent.clientOrderId, to: "acked" });
    // Marketable order: walks CURRENT depth (latency modelled by requiring book freshness at now - latency; no OHLC-touch fills).
    const w = book.walk(intent.side, D(intent.size));
    if (w.filled.isZero()) { this.append({ k: "state", id: intent.clientOrderId, to: "cancelled", reason: "no liquidity" }); return this.orders.get(intent.clientOrderId)!; }
    const fee = w.notional.mul(D(this.feeBps)).div("10000");
    const ref = intent.side === "buy" ? ba!.price : bb!.price;
    const slip = w.avgPrice!.sub(ref).div(ref).toNumber() * 1e4 * (intent.side === "buy" ? 1 : -1);
    const needCash = intent.side === "buy" && !(pos && pos.size.sign() < 0 && pos.size.abs().gte(w.filled)) ? w.notional.add(fee) : Decimal.zero;
    if (needCash.gt(this.acct.cash)) { this.append({ k: "state", id: intent.clientOrderId, to: "cancelled", reason: "insufficient cash" }); return this.orders.get(intent.clientOrderId)!; }
    this.append({ k: "fill", side: intent.side, instrumentId: intent.instrumentId, fill: { orderId: intent.clientOrderId, price: w.avgPrice!.toString(), size: w.filled.toString(), fee: fee.toString(), at: now + this.latencyMs, method: "book_walk", slippageBps: slip } });
    if (!w.remaining.isZero()) this.append({ k: "state", id: intent.clientOrderId, to: "partial" }), this.append({ k: "state", id: intent.clientOrderId, to: "cancelled", reason: `IOC remainder ${w.remaining} unfilled` });
    else this.append({ k: "state", id: intent.clientOrderId, to: "filled" });
    return this.orders.get(intent.clientOrderId)!;
  }

  private append(e: JournalEntry) { this.journal.push(e); this.apply(e, true); }
  private apply(e: JournalEntry, live: boolean) {
    if (!live) this.journal.push(e);
    switch (e.k) {
      case "order": this.orders.set(e.intent.clientOrderId, { clientOrderId: e.intent.clientOrderId, intent: e.intent, state: "new", filled: "0", fills: [], risk: e.risk }); break;
      case "state": { const o = this.orders.get(e.id)!; if (!NEXT[o.state].includes(e.to)) throw new Error(`illegal transition ${o.state}->${e.to}`); o.state = e.to; if (e.reason) o.reason = e.reason; break; }
      case "fill": {
        const o = this.orders.get(e.fill.orderId)!; this.lastOrderAt.set(e.instrumentId, o.intent.createdAt); o.fills.push(e.fill); o.filled = D(o.filled).add(e.fill.size).toString();
        const px = D(e.fill.price), sz = D(e.fill.size), fee = D(e.fill.fee), notional = px.mul(sz);
        const p = this.positions.get(e.instrumentId) ?? { size: Decimal.zero, avg: Decimal.zero }; this.acct.fees = this.acct.fees.add(fee);
        const dq = e.side === "buy" ? sz : sz.neg();
        this.acct.cash = this.acct.cash.sub(dq.mul(px)).sub(fee); this.acct.realized = this.acct.realized.sub(fee);
        if (p.size.isZero() || p.size.sign() === dq.sign()) { // open / increase: weighted average entry
          const tot = p.size.abs().add(sz); p.avg = p.size.abs().mul(p.avg).add(sz.mul(px)).div(tot, 18); p.size = p.size.add(dq);
        } else { // reduce / close / flip
          const closing = sz.lt(p.size.abs()) ? sz : p.size.abs();
          this.acct.realized = this.acct.realized.add((p.size.sign() > 0 ? px.sub(p.avg) : p.avg.sub(px)).mul(closing));
          const rest = sz.sub(closing); p.size = p.size.add(dq);
          if (rest.sign() > 0) p.avg = px; else if (p.size.isZero()) p.avg = Decimal.zero;
        }
        void notional; this.positions.set(e.instrumentId, p); break;
      }
      case "kill": this.killSwitch = e.on; if (e.on) for (const o of this.orders.values()) if (o.state === "acked" || o.state === "partial") o.state = "cancelled"; break;
    }
  }
  /** Restart: rebuild an identical engine from the journal alone. */
  static recover(policy: RiskPolicy, journal: JournalEntry[], startCash = "10000", feeBps = 10) { return new PaperEngine(policy, startCash, feeBps, 150, JSON.parse(JSON.stringify(journal))); }
  get limits() { return { maxOrderNotional: D(this.policy.maxOrderNotional), maxPositionNotional: D(this.policy.maxPositionNotional) }; }
  /** Net position size (signed base units) for an instrument. */
  position(id: string) { return this.positions.get(id)?.size ?? Decimal.zero; }
  /** Mark-to-market equity = cash + signed size * mark (fees already in cash). */
  equity(marks: Map<string, Decimal>) { let e = this.acct.cash; for (const [i, p] of this.positions) e = e.add(p.size.mul(marks.get(i) ?? Decimal.zero)); return e; }
}
