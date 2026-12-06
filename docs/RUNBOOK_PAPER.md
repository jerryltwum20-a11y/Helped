# Paper forward-test runbook (simulated money only)

**Goal:** observe whether the daily EMA20/50 long/short rule behaves like its backtest, with **no parameter changes**, for 4–8 weeks (aim for >= 8 round trips) before anyone considers a funded challenge. Zero trades is a valid outcome. Nothing here places real orders; no exchange keys exist in this project.

## 1. Start (your machine/server; secrets are yours, never commit them)
```bash
export AXON_WEBHOOK_SECRET=$(openssl rand -hex 16)   # >=16 chars
export AXON_ADMIN_TOKEN=$(openssl rand -hex 16)      # different value; operator only
export AXON_APPROVED_STRATEGIES=axon-ema-20-50
export AXON_ALLOW_SHORT=1
# match the backtest's 25% allocation on a $10k paper account:
export AXON_MAX_ORDER_NOTIONAL=5200 AXON_MAX_POSITION_NOTIONAL=2600 AXON_MAX_PORTFOLIO_NOTIONAL=5200 AXON_MAX_SPREAD_BPS=15
npm start        # binds 127.0.0.1; journal: data/paper-journal.jsonl (replayed on restart)
```
## 2. Signals — pick ONE source
- **Built-in runner (no TradingView plan needed):** cron once a day shortly after 00:05 UTC: `node --experimental-transform-types scripts/paper-runner.ts` (BTC, ETH). Idempotent: unchanged direction = hold.
- **TradingView alert (paid plan, public HTTPS URL you host):** webhook to `/api/v1/webhook/tradingview`, message:
  `{"secret":"<AXON_WEBHOOK_SECRET>","strategy":"axon-ema-20-50","action":"{{strategy.market_position}}","symbol":"{{ticker}}","time":"{{timenow}}"}`
  (`{{strategy.market_position}}` yields long/short/flat). Add the Pine strategy in `pine/axon_ema_trend.pine` on BTCUSD & ETHUSD **daily**. Test one alert by hand first. Don't run both sources at once.
## 3. Review
`node --experimental-transform-types scripts/paper-report.ts` (read-only) — equity, fills, rejections, modelled slippage, drift flags. `GET /api/v1/paper/status` for raw state.
## 4. Emergency stop
`curl -X POST localhost:8787/api/v1/ops/kill -H "Authorization: Bearer $AXON_ADMIN_TOKEN" -d '{"on":true}'` — blocks new orders, persists across restarts. It does **not** flatten open paper positions; the response lists remaining exposure. Release with `{"on":false}`.
## 5. What would make us stop or reject the strategy
Drawdown beyond the worst validated (-7.2%), modelled slippage >2x assumption, >30% rejections, or behaviour that clearly diverges from the TradingView Strategy Tester run of the same rule. Do not "fix" it mid-test; end the test, write down why, and start a new pre-registered study.
## Known limits
Coinbase REST book has no provider timestamp; fills use aggregated top ~50 levels; no funding/borrow on paper shorts; flips are one order and share the per-instrument entry cooldown; the live signal today is **short** on both BTC and ETH — a research observation, not advice.
