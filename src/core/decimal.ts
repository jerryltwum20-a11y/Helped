/** Exact decimal arithmetic (bigint coefficient, base-10 scale). Used for prices, sizes, fees, ledger. */
export class Decimal {
  private constructor(readonly coef: bigint, readonly scale: number) {}

  static parse(s: string | number | Decimal): Decimal {
    if (s instanceof Decimal) return s;
    let str = typeof s === "number" ? numToStr(s) : s.trim();
    const m = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(str);
    if (!m) throw new RangeError(`Invalid decimal: ${JSON.stringify(s)}`);
    const [, sign, int, frac = "", exp = "0"] = m;
    let scale = frac.length - Number(exp);
    let coef = BigInt(int! + frac);
    if (scale < 0) { coef *= 10n ** BigInt(-scale); scale = 0; }
    if (sign === "-") coef = -coef;
    return new Decimal(coef, scale).norm();
  }
  static zero = new Decimal(0n, 0);
  private norm(): Decimal {
    let c = this.coef, s = this.scale;
    while (s > 0 && c % 10n === 0n) { c /= 10n; s--; }
    return new Decimal(c, s);
  }
  private align(o: Decimal): [bigint, bigint, number] {
    const s = Math.max(this.scale, o.scale);
    return [this.coef * 10n ** BigInt(s - this.scale), o.coef * 10n ** BigInt(s - o.scale), s];
  }
  add(o: Decimal | string): Decimal { const d = Decimal.parse(o); const [a, b, s] = this.align(d); return new Decimal(a + b, s).norm(); }
  sub(o: Decimal | string): Decimal { const d = Decimal.parse(o); const [a, b, s] = this.align(d); return new Decimal(a - b, s).norm(); }
  mul(o: Decimal | string): Decimal { const d = Decimal.parse(o); return new Decimal(this.coef * d.coef, this.scale + d.scale).norm(); }
  /** Division to `scale` fractional digits, rounding half away from zero. Throws on zero divisor. */
  div(o: Decimal | string, scale = 18): Decimal {
    const d = Decimal.parse(o);
    if (d.coef === 0n) throw new RangeError("Division by zero");
    const num = this.coef * 10n ** BigInt(scale + d.scale);
    const den = d.coef * 10n ** BigInt(this.scale);
    let q = num / den; const r = num % den;
    if (abs(r) * 2n >= abs(den)) q += (num < 0n) !== (den < 0n) ? -1n : 1n;
    return new Decimal(q, scale).norm();
  }
  cmp(o: Decimal | string): -1 | 0 | 1 { const d = Decimal.parse(o); const [a, b] = this.align(d); return a < b ? -1 : a > b ? 1 : 0; }
  eq(o: Decimal | string) { return this.cmp(o) === 0; }
  lt(o: Decimal | string) { return this.cmp(o) < 0; }
  gt(o: Decimal | string) { return this.cmp(o) > 0; }
  lte(o: Decimal | string) { return this.cmp(o) <= 0; }
  gte(o: Decimal | string) { return this.cmp(o) >= 0; }
  neg(): Decimal { return new Decimal(-this.coef, this.scale); }
  abs(): Decimal { return this.coef < 0n ? this.neg() : this; }
  isZero() { return this.coef === 0n; }
  sign(): -1 | 0 | 1 { return this.coef < 0n ? -1 : this.coef > 0n ? 1 : 0; }
  /** Floor to a multiple of `step` (e.g. tick size). */
  floorTo(step: Decimal | string): Decimal {
    const st = Decimal.parse(step); const [a, b] = this.align(st);
    let q = a / b; if (a % b !== 0n && a < 0n) q -= 1n;
    return st.mul(new Decimal(q, 0));
  }
  /** Lossy: statistics/rendering only. Never feed back into accounting. */
  toNumber(): number { return Number(this.toString()); }
  toString(): string {
    const neg = this.coef < 0n; const digits = abs(this.coef).toString().padStart(this.scale + 1, "0");
    const i = digits.slice(0, digits.length - this.scale); const f = digits.slice(digits.length - this.scale);
    return (neg ? "-" : "") + i + (f ? "." + f : "");
  }
  toJSON() { return this.toString(); }
}
const abs = (x: bigint) => (x < 0n ? -x : x);
function numToStr(n: number): string {
  if (!Number.isFinite(n)) throw new RangeError("Non-finite number");
  return n.toString();
}
export const D = (s: string | number | Decimal) => Decimal.parse(s);
