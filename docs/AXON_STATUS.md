# AXON — status ledger, data catalog, risk policy, acceptance (session 1)

**Baseline finding:** the repository contained only a README. There was no existing AXON codebase, identity, loader or tests to preserve. Everything below is new. The full 15-module directive is **not** complete; this ledger says exactly what is.

## Ledger (verified = acceptance test passes)
| Item | State | Evidence |
|---|---|---|
| Exact decimals (bigint) | verified | `test/core.test.ts` |
| Event envelope, dedupe, quarantine, `available_at` | verified | `test/core.test.ts` |
| Instrument registry (BTC/ETH/SOL spot; Coinbase, Kraken, OKX) | implemented, symbols `unverified` (tick/lot not checked against live metadata) | `src/core/registry.ts` |
| Candle builder from trades (UTC buckets, late trades, no_trade vs missing_feed, no forward fill) | verified | `test/core.test.ts` |
| Indicators SMA/EMA/RSI/MACD/Bollinger/ATR/VWAP/OBV/StochRSI | SMA/EMA/RSI verified on hand vectors; others implemented, **not yet tested** | `src/market/indicators.ts` |
| L2 order book: sequence gap, crossed book, buffer replay, imbalance, depth walk | verified | `test/core.test.ts` |
| Liquidity grid (LIQ data layer) | verified (causality/invalid-skip); **no UI, no live feed** | `src/market/orderbook.ts` |
| Footprint, delta, CVD, POC, value area, diagonal imbalance, unknown side | verified (hand calcs); **no UI, no live trade feed** | `src/market/footprint.ts` |
| Backtester (next-open fills, fees, slippage, forced close) | verified (causality, cost math) | `test/backtest.test.ts` |
| Recent-data backtest + holdout + Kraken cross-check + chart viewer | verified run on real data 2026-12-06 | `scripts/run-backtest.ts`, `docs/screenshot-backtest-*.png` |
| Risk gate + paper engine (idempotent ids, monotonic states, kill switch, journal replay, paper-only mode, LLM/external signals rejected) | implemented, typechecks, **tests not yet written** | `src/paper/risk.ts`, `src/paper/engine.ts` |
| VWAP entry-signal engine (session-anchored reversion + pullback; stop/target/expiry; fails closed; `validated` flag) | verified math/causality; **strategies FAIL out-of-sample gate** | `src/analytics/vwap.ts`, `test/vwap.test.ts`, `npm run vwap` |
| WebSocket ingestion, DB, API per spec, command palette, loader, workspaces | **not started** | — |
| Modules 02,04–12,14,15 (liquidations, whale, options, news, capital flow, memory, regime, XVEN, fundamentals, Oracle, Alpha) | **not started** | — |
| Live execution | does not exist in this codebase | — |
| Agent network, LAB sandbox | **not started** | — |

## Data catalog (actual)
| Source | Use | Auth | Status |
|---|---|---|---|
| Coinbase Exchange public `/products/{id}/candles` | 1h OHLCV, 2000 bars | none | live, read-only, verified |
| Kraken public `/0/public/OHLC` | cross-check only (720 bars) | none | live, read-only, verified |
| OKX public | reachable; adapter not written | none | not integrated |
| Binance | HTTP 451 from this region; **not bypassed** | — | blocked |
| All others (Nansen, Glassnode, CoinGlass, Deribit, …) | no credentials/licensing reviewed | — | not integrated |

Provider terms/redistribution rights were **not** reviewed; viewer is local research use. Charts use TradingView *Lightweight Charts* (Apache-2.0, attribution shown). TradingView.com itself offers no sanctioned data/automation API and was not used.

## Backtest result (1h, fee 10 bps + slippage 5 bps per side, long-only, 60/40 chronological split, params fit on train only)
Holdout (2026-11-03 → 2026-12-06) was a −35% to −42% drawdown market for BTC/ETH/SOL.
- smaCross and rsiRevert lost on BTC and ETH holdout; SOL rsiRevert +2.97% over 8 trades (PF 1.38) — not significant, one of six comparisons, no multiple-comparison correction applied.
- **No edge is demonstrated.** Single market regime, ~33 days holdout, few trades, grid selection on train.

## Risk policy (as implemented)
Research and simulated backtests only. No order routing, no keys, no private endpoints. Server serves a static allowlist and read-only JSON. Paper trading and the risk gate in the directive are unbuilt, so nothing here may be treated as execution-ready.

## Rollback
`git revert` the session commit; no migrations or external state exist.

## VWAP strategy result (15m, ~52 days to 2026-12-06, 60/40 split, 10+5 bps/side, gate: >=20 trades, net>0, PF>=1.2, profitable at 2x costs)
All six combinations (reversion/pullback x BTC/ETH/SOL) lost money on train AND holdout (holdout -4.7% to -14.5%, PF 0.05-0.75) and fail the gate; their signals are labelled UNVALIDATED and are not paper-eligible. Long-only spot in a ~-40% market is a hostile test; this is one regime, not proof VWAP has no edge. Not tuned further to avoid data-snooping. Next: multi-regime history, perp shorts, and a pre-registered regime filter.

## Prop-firm readiness study (pre-registered; `scripts/prop-study.ts`)
2 years of 1h Coinbase candles (2024-12-07 → 2026-12-06, 0 missing bars), BTC/ETH/SOL; long **and short** VWAP reversion/pullback; 0.5% risk per trade; costs 10+5 bps/side; chronological 50% train / 25% validation / 25% final test. Grid (16 configs) and selection rule (>=40 train trades, net>0, PF>1.1 on train AND PF>1, net>0 on validation) were fixed before viewing results. Final test is run only for a configuration that survives both.
**Result: 0 of 16 configurations survived on any asset; the final test was never run.** No tradable VWAP edge found. Observation: SOL reversion won ~50-55% of trades yet lost 37% (PF 0.60) — win rate is not a usable target. BTC/ETH best-by-train configs had only 5-9 trades (statistically meaningless). The period was a bear market (BTC -55%, SOL -75%), so shorts were tested in favourable conditions and still showed no stable edge.
Prop-firm simulator (`propSim`: target, daily-loss, static max-DD, rolling windows) is built and tested but has nothing validated to evaluate. No tuning beyond the pre-registered grid was done, deliberately.
