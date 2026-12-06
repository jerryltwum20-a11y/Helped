/** Pure, causal indicators. Output[i] depends only on input[0..i] (no look-ahead, no repainting of closed bars). NaN = not enough data. */
const nan = () => NaN;
export function sma(x: number[], n: number): number[] {
  const o = x.map(nan); let s = 0;
  for (let i = 0; i < x.length; i++) { s += x[i]!; if (i >= n) s -= x[i - n]!; if (i >= n - 1) o[i] = s / n; }
  return o;
}
/** EMA seeded with SMA of first n values; alpha = 2/(n+1). */
export function ema(x: number[], n: number): number[] {
  const o = x.map(nan); if (x.length < n) return o;
  const a = 2 / (n + 1); let e = x.slice(0, n).reduce((p, c) => p + c, 0) / n; o[n - 1] = e;
  for (let i = n; i < x.length; i++) { e = a * x[i]! + (1 - a) * e; o[i] = e; }
  return o;
}
/** Wilder RSI. avgGain/avgLoss seeded by simple mean of first n changes, then Wilder smoothing. avgLoss=0 -> 100 (avgGain=0 too -> 50). */
export function rsi(x: number[], n = 14): number[] {
  const o = x.map(nan); if (x.length <= n) return o;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = x[i]! - x[i - 1]!; if (d > 0) g += d; else l -= d; }
  g /= n; l /= n; o[n] = rs(g, l);
  for (let i = n + 1; i < x.length; i++) { const d = x[i]! - x[i - 1]!; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; o[i] = rs(g, l); }
  return o;
}
const rs = (g: number, l: number) => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
export function macd(x: number[], fast = 12, slow = 26, sig = 9) {
  const f = ema(x, fast), s = ema(x, slow);
  const line = x.map((_, i) => (isNaN(f[i]!) || isNaN(s[i]!) ? NaN : f[i]! - s[i]!));
  const first = line.findIndex(v => !isNaN(v)); const signal = x.map(nan);
  if (first >= 0) { const e = ema(line.slice(first), sig); e.forEach((v, i) => (signal[first + i] = v)); }
  return { line, signal, hist: line.map((v, i) => v - signal[i]!) };
}
/** Bollinger with population standard deviation over the window. */
export function bollinger(x: number[], n = 20, k = 2) {
  const mid = sma(x, n);
  const sd = x.map((_, i) => { if (i < n - 1) return NaN; let v = 0; for (let j = i - n + 1; j <= i; j++) v += (x[j]! - mid[i]!) ** 2; return Math.sqrt(v / n); });
  return { mid, upper: mid.map((m, i) => m + k * sd[i]!), lower: mid.map((m, i) => m - k * sd[i]!) };
}
/** Wilder ATR; TR uses previous close. First ATR = mean of first n TRs (index n). */
export function atr(h: number[], l: number[], c: number[], n = 14): number[] {
  const o = c.map(nan); if (c.length <= n) return o;
  const tr = c.map((_, i) => (i === 0 ? h[0]! - l[0]! : Math.max(h[i]! - l[i]!, Math.abs(h[i]! - c[i - 1]!), Math.abs(l[i]! - c[i - 1]!))));
  let a = 0; for (let i = 1; i <= n; i++) a += tr[i]!; a /= n; o[n] = a;
  for (let i = n + 1; i < c.length; i++) { a = (a * (n - 1) + tr[i]!) / n; o[i] = a; }
  return o;
}
/** VWAP resetting at each UTC day boundary (convention: session = UTC calendar day), typical price (h+l+c)/3. */
export function vwapUtcDay(t: number[], h: number[], l: number[], c: number[], v: number[]): number[] {
  const o: number[] = []; let day = -1, pv = 0, vv = 0;
  for (let i = 0; i < t.length; i++) {
    const d = Math.floor(t[i]! / 864e5); if (d !== day) { day = d; pv = 0; vv = 0; }
    pv += ((h[i]! + l[i]! + c[i]!) / 3) * v[i]!; vv += v[i]!; o.push(vv > 0 ? pv / vv : NaN);
  }
  return o;
}
export function obv(c: number[], v: number[]): number[] {
  const o: number[] = []; let s = 0;
  for (let i = 0; i < c.length; i++) { if (i > 0) s += c[i]! > c[i - 1]! ? v[i]! : c[i]! < c[i - 1]! ? -v[i]! : 0; o.push(s); }
  return o;
}
export function stochRsi(x: number[], rsiN = 14, stochN = 14) {
  const r = rsi(x, rsiN);
  return r.map((_, i) => { if (i < rsiN + stochN - 1) return NaN; const w = r.slice(i - stochN + 1, i + 1); const hi = Math.max(...w), lo = Math.min(...w); return hi === lo ? NaN : (r[i]! - lo) / (hi - lo); });
}
