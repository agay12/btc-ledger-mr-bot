# btc-ledger mean-reversion bot

Entry for [BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4).

Node 22 bot answering each 15-minute BTC-quoted candle with one JSON decision
(hold / buy / sell, >=20% of total holdings, 0.3% fee per trade). Short-horizon
mean reversion with drawdown-aware exits; exact BigInt arithmetic, deterministic.

Official grade-local (practice window): score 1,108,678,260,000 pBTC
(1.1637 BTC final, 4.73% worst drawdown, 3 trades) vs momentum baseline
620,892,344,722 pBTC (21.2% drawdown). See STRATEGY.md.

![make.fun](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)
![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/agay12/btc-ledger-mr-bot/rank.svg)
![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/agay12/btc-ledger-mr-bot/reward.svg)
