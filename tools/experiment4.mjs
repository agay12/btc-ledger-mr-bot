import { loadSteps, runBot } from './sim.mjs';
const { universe, steps } = loadSteps();

// MR with configurable exit set.
function make(L, xn, yExit, stopPct, buyPct, exitDevMode) {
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
    if (dev > yExit || mark < -stopPct) return { action: 'sell', pct: 100 };
    return { action: 'hold' };
  };
}

const res = [];
function t(tag, f) { const r = runBot(universe, steps, f); res.push({ tag, score: r.score, final: r.final, dd: r.ddPpm, trades: r.trades }); }

// exit-at-or-above entry (take any profit), with various stops
for (const L of [4, 6, 8])
  for (const xn of [0.005, 0.008, 0.01])
    for (const stopPct of [0.002, 0.005, 0.01, 0.999])
      for (const buyPct of [50, 100])
        t(`mr L${L} x${xn} y0 stop${stopPct} b${buyPct}`, make(L, xn, 0.0, stopPct, buyPct));
// small positive exit
for (const L of [4, 6, 8])
  for (const xn of [0.005, 0.008])
    for (const yExit of [0.003, 0.005, 0.01])
      for (const stopPct of [0.005, 0.01])
        t(`mr L${L} x${xn} y${yExit} stop${stopPct} b100`, make(L, xn, yExit, stopPct, 100));
res.sort((a, b) => (a.score > b.score ? -1 : 1));
for (const r of res.slice(0, 20)) console.log(r.tag, r.score.toString(), 'final', r.final.toString(), 'dd', r.dd.toString(), 'trades', r.trades);
console.log('n =', res.length);
