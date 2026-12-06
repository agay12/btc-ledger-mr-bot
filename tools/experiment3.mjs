import { loadSteps, runBot } from './sim.mjs';
const { universe, steps } = loadSteps();

// Mean reversion: buy when close deviates below SMA(L) by more than xn; sell when dev > ydn
// or position marked down more than stopPct from its entry open. Deterministic, per-asset.
function make(L, xn, ydn, buyPct, stopPct, sellPct) {
  const hist = new Map(), entry = new Map();
  return (k, cd, st) => {
    let h = hist.get(cd.asset); if (!h) hist.set(cd.asset, h = []);
    h.push(cd);
    const held = st.qty.get(cd.asset) > 0n;
    const n = h.length;
    if (n < L) return { action: 'hold' };
    let sma = 0n; for (let i = n - L; i < n; i++) sma += h[i].c;
    const avg = sma / BigInt(L);
    const dev = Number(cd.c) / Number(avg) - 1;
    if (!held) {
      if (dev < -xn) { entry.set(cd.asset, cd.o); return { action: 'buy', pct: buyPct }; }
      return { action: 'hold' };
    }
    const en = entry.get(cd.asset);
    const mark = en ? Number(cd.c) / Number(en) - 1 : 0;
    if (dev > ydn || mark < -stopPct) return { action: 'sell', pct: sellPct };
    return { action: 'hold' };
  };
}

const res = [];
for (const L of [3, 4, 5, 6, 7, 8, 10, 12])
  for (const xn of [0.003, 0.004, 0.005, 0.006, 0.008])
    for (const ydn of [0.01, 0.015, 0.02, 0.025])
      for (const buyPct of [40, 60, 80, 100])
        for (const stopPct of [0.015, 0.02, 0.03, 0.999]) {
          const r = runBot(universe, steps, make(L, xn, ydn, buyPct, stopPct, 100));
          res.push({ L, xn, ydn, buyPct, stopPct, score: r.score, final: r.final, dd: r.ddPpm, trades: r.trades });
        }
res.sort((a, b) => (a.score > b.score ? -1 : 1));
for (const r of res.slice(0, 20)) console.log(JSON.stringify({ ...r, score: r.score.toString(), final: r.final.toString(), dd: r.dd.toString() }));
console.log('n =', res.length);
