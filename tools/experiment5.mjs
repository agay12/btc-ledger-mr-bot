import { loadSteps, runBot } from './sim.mjs';
const { universe, steps } = loadSteps();

// MR core + optional equity circuit breaker: track peak of reported equity; if current drawdown
// from peak exceeds cb, sell everything held (once), re-arm when drawdown recovers under reArm.
function make(L, xn, yExit, stopPct, buyPct, cb = null, reArm = 0.005) {
  const hist = new Map(), entry = new Map();
  let peak = null, tripped = false;
  return (k, cd, st) => {
    let h = hist.get(cd.asset); if (!h) hist.set(cd.asset, h = []);
    h.push(cd);
    const held = st.qty.get(cd.asset) > 0n;
    const n = h.length;
    if (n < L) { peak = st.equity; return { action: 'hold' }; }
    let sma = 0n; for (let i = n - L; i < n; i++) sma += h[i].c;
    const avg = sma / BigInt(L);
    const dev = Number(cd.c) / Number(avg) - 1;
    if (!held) {
      const dd = Number(st.equity) / Number(peak) - 1;
      if (dd > -reArm) tripped = false;
      if (dev < -xn && !tripped) { entry.set(cd.asset, cd.o); return { action: 'buy', pct: buyPct }; }
      return { action: 'hold' };
    }
    const en = entry.get(cd.asset);
    const mark = en ? Number(cd.c) / Number(en) - 1 : 0;
    peak = peak < st.equity ? st.equity : peak;
    const dd = Number(st.equity) / Number(peak) - 1;
    if (cb !== null && dd < -cb) { tripped = true; return { action: 'sell', pct: 100 }; }
    if (dev > yExit || mark < -stopPct) return { action: 'sell', pct: 100 };
    return { action: 'hold' };
  };
}

const res = [];
function t(tag, f) { const r = runBot(universe, steps, f); res.push({ tag, score: r.score, final: r.final, dd: r.ddPpm, trades: r.trades }); }

for (const [L, xn, yExit] of [[8, 0.008, 0.025], [5, 0.008, 0.02], [4, 0.005, 0.01], [6, 0.008, 0.02], [4, 0.005, 0.02], [12, 0.008, 0.025], [4, 0.004, 0.01], [3, 0.005, 0.015]])
  for (const cb of [null, 0.01, 0.02, 0.03])
    for (const stopPct of [0.02, 0.999])
      t(`L${L} x${xn} y${yExit} cb${cb} s${stopPct}`, make(L, xn, yExit, stopPct, 100, cb));
res.sort((a, b) => (a.score > b.score ? -1 : 1));
for (const r of res) console.log(r.tag, r.score.toString(), 'final', r.final.toString(), 'dd', r.dd.toString(), 'trades', r.trades);
