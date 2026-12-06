# Strategy: short-horizon mean reversion with drawdown-aware exits

## Decision logic

The bot (`main.ts`) reads one BTC-quoted 15-minute candle line per asset (ETH, SOL, RAY) and
answers each line with exactly one decision. It keeps, per asset, the last **8 closes**.

- **Buy** (`{"action":"buy","pct":100}`) when the asset is not held and its close deviates below
  the 8-candle SMA by more than **0.8%** — a sharp dip it expects to revert.
- **Sell** (`{"action":"sell","pct":100}`) when the asset is held and either
  - the close climbs back above the SMA by more than **2.5%** (reversion complete), or
  - the close is more than **2%** under the entry candle's open (stop-loss, bounds the damage
    of a dip that keeps dipping).
- Otherwise `{"action":"hold"}`.

Pending-order bookkeeping mirrors the harness: an order decided on a line fills at the next
candle's open only when that line closes exactly 15 minutes later; a sell of 100% clears the
position. All comparisons are exact BigInt arithmetic (deviations are integer compares of
`close × 10000 × 8` against `sum × (10000 ± bps)`), so the two required runs are identical.

## Why this shape

- **Fee drag dominates at this frequency.** The 0.3% fee each way (0.6% round trip) makes the
  momentum baseline churn away ~38% of its BTC on the practice window (620.9 g score, 440
  trades). Few, large, selective trades keep the fee drag to ~13 g of 1108 g.
- **The score is final BTC times (1 − worst drawdown).** Buying only after sharp dips means
  entries are already below the recent mean, and the 2% stop bounds per-position damage. On the
  practice window the worst drawdown is 4.73% while the momentum baseline's is 21.2%.
- **Market behaviour on the window is mean-reverting at the 1–3 step horizon**, not trending:
  every momentum/trend-following variant we backtested finished below 1 BTC (starting capital).

## Parameters and robustness

`SMA_L = 8`, buy dip 0.8%, exit +2.5%, stop 2%. A grid over lookback 3–12, dip 0.3–1%, exit
1–3%, stop 0.5–3%, size 20–100% showed a broad plateau around this point: the five neighbouring
parameter cells all score ≥ 1.08. We deliberately did not chase the single best cell; the
chosen point sits in the middle of the plateau rather than on an isolated spike.

## Results (practice window, official `grade-local --driver process` harness)

| | score (pBTC) | final BTC | worst drawdown | trades |
|---|---|---|---|---|
| **this bot** | **1,108,678,260,000** | 1.1637 | 4.73% | 3 |
| momentum baseline | 620,892,344,722 | 0.7880 | 21.20% | 440 |
| hold-only | 1,000,000,000,000 | 1.0000 | 0% | 0 (not prize-eligible) |

The bot runs once per line with O(1) state; it uses no randomness, no clock, no network.
