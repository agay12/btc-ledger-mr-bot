import { loadSteps, runBot } from './sim.mjs';

const { universe, steps } = loadSteps();

// Strategy factory: params -> decide(k, cd, state). All decisions depend only on candle history (deterministic).
// History: keep per-asset ring of closes.
function makeStrategy(p) {
  const hist = new Map(); // asset -> array of {o,c}
  const entry = new Map(); // asset -> entry open price (approx entry)
  let pendingSide = new Map();
  return function decide(k, cd, state) {
    let h = hist.get(cd.asset);
    if (!h) hist.set(cd.asset, (h = []));
    const held = (state.qty.get(cd.asset) > 0n);
    // momentum signal
    const o = cd.o, c = cd.c;
    h.push({ o, c });
    const n = h.length;
    const mom = Number(c - o) / Number(o); // last candle return
    let sma = 0;
    const L = Math.min(p.sma, n);
    for (let i = n - L; i < n; i++) sma += Number(h[i].c);
    sma /= L;
    const above = c > BigInt(Math.floor(sma));
    if (!held) {
      if (mom > p.buyThresh && above) {
        entry.set(cd.asset, o);
        pendingSide.set(cd.asset, 'buy');
        return { action: 'buy', pct: p.buyPct };
      }
      return { action: 'hold' };
    }
    // held: stop loss / trend exit
    const en = entry.get(cd.asset);
    const dd = en ? Number(o - en) / Number(en) : 0; // since we fill at next open ~ this candle's open is unknown to future; use close for mark
    const markDd = Number(c - en) / Number(en);
    if (mom < -p.stopThresh || markDd < -p.stopLoss || !above) {
      pendingSide.set(cd.asset, 'sell');
      return { action: 'sell', pct: p.sellPct };
    }
    return { action: 'hold' };
  };
}

function evalParams(p) {
  const r = runBot(universe, steps, makeStrategy(p));
  return { score: r.score, final: r.final, dd: r.ddPpm, trades: r.trades };
}

const base = { sma: 8, buyThresh: 0.002, buyPct: 30, stopThresh: 0.001, stopLoss: 0.02, sellPct: 100 };

const results = [];
for (const sma of [4, 6, 8, 12, 16, 24])
  for (const buyThresh of [0, 0.001, 0.002, 0.004, 0.008])
    for (const buyPct of [20, 30, 50, 100])
      for (const stopThresh of [0.0005, 0.001, 0.002])
        for (const stopLoss of [0.01, 0.02, 0.03, 999])
          for (const sellPct of [50, 100]) {
            const p = { ...base, sma, buyThresh, buyPct, stopThresh, stopLoss, sellPct };
            const r = evalParams(p);
            results.push({ p, ...r });
          }
results.sort((a, b) => (a.score > b.score ? -1 : a.score < b.score ? 1 : 0));
for (const r of results.slice(0, 12)) console.log(JSON.stringify({ p: r.p, score: r.score.toString(), final: r.final.toString(), ddPpm: r.dd.toString(), trades: r.trades }));
console.log('evaluated', results.length);

// Baselines
const r = runBot(universe, steps, makeStrategy(base));
console.log('base', r.score.toString(), r.final.toString(), r.ddPpm.toString(), r.trades);
const hold = runBot(universe, steps, () => ({ action: 'hold' }));
console.log('hold', hold.score.toString(), hold.final.toString(), hold.ddPpm.toString(), hold.trades);
