import { loadSteps, runBot } from './sim.mjs';
const { universe, steps } = loadSteps();

// Generic: decide computed from per-asset history array of candles {o,c,l,h} (BTC-quoted).
function evalStrat(name, make) {
  const r = runBot(universe, steps, make());
  console.log(name, 'score', r.score.toString(), 'final', r.final.toString(), 'dd', r.ddPpm.toString(), 'trades', r.trades);
  return { name, score: r.score, final: r.final, dd: r.ddPpm, trades: r.trades, make };
}

// A: mean reversion on z-score of close vs SMA: buy when ret over L steps < -x, sell when > +y.
function mr(L, xn, ydn, buyPct, sellPct, stopPct) {
  return () => {
    const hist = new Map(), entry = new Map();
    return (k, cd, st) => {
      let h = hist.get(cd.asset); if (!h) hist.set(cd.asset, h = []);
      h.push(cd);
      const held = st.qty.get(cd.asset) > 0n;
      const n = h.length;
      if (n < L) return { action: 'hold' };
      let sma = 0n; for (let i = n - L; i < n; i++) sma += h[i].c;
      const cur = held && entry.has(cd.asset) ? entry.get(cd.asset) : cd.c;
      const ret = (cd.c * 10000n) / sma / BigInt(L); // per-step avg rel
      const base = 10000n;
      if (!held) {
        // dev = c/sma - 1
        const dev = Number(cd.c) / Number(sma / BigInt(L)) - 1;
        if (dev < -xn) { entry.set(cd.asset, cd.o); return { action: 'buy', pct: buyPct }; }
        return { action: 'hold' };
      }
      const dev = Number(cd.c) / Number(sma / BigInt(L)) - 1;
      const mark = Number(cd.c) / Number(cur) - 1;
      if (dev > ydn || mark < -stopPct) return { action: 'sell', pct: sellPct };
      return { action: 'hold' };
    };
  };
}

const res = [];
for (const L of [4, 6, 8, 12, 16, 24, 48])
  for (const xn of [0.005, 0.01, 0.02, 0.03])
    for (const ydn of [0.005, 0.01, 0.02])
      for (const buyPct of [20, 50, 100])
        for (const stopPct of [0.01, 0.02, 0.999])
          res.push(evalStrat(`mr L${L} x${xn} y${ydn} b${buyPct} s${stopPct}`, mr(L, xn, ydn, buyPct, 100, stopPct)));

res.sort((a, b) => (a.score > b.score ? -1 : 1));
console.log('TOP:');
for (const r of res.slice(0, 15)) console.log(r.name, r.score.toString(), 'final', r.final.toString(), 'dd', r.dd.toString(), 'trades', r.trades);
