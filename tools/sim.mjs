// Local exact simulator of the harness: replicates sim/btc-ledger/ledger.ts (runLedger + scoreOf)
// and dataset.ts ledgerStepsOf for the practice window. Pure BigInt, no floats in scoring.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

const PBTC = 10n ** 12n, QTY = 10n ** 12n, BPS = 10000n, FEE = 30n, STEP_MS = 15 * 60_000;
export const afterFee = (x) => (x * (BPS - FEE)) / BPS;
export const value = (q, p) => (q * p) / QTY;
export const START = PBTC;

const KIT = process.env.KIT_DIR ?? '/root/work/elha-btc/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4-kit';
const DS = join(KIT, 'dataset');

function loadSeries(name) {
  const raw = gunzipSync(readFileSync(join(DS, 'candles', `${name}.ndjson.gz`))).toString('utf8');
  const out = new Map();
  for (const line of raw.split('\n')) {
    if (!line) continue;
    const j = JSON.parse(line);
    out.set(j.t, { t: j.t, o: BigInt(j.o), h: BigInt(j.h), l: BigInt(j.l), c: BigInt(j.c), v: 0n });
  }
  return out;
}

export function loadSteps() {
  const manifest = JSON.parse(readFileSync(join(DS, 'manifest.json'), 'utf8'));
  const universe = manifest.universe;
  const w = manifest.window;
  const btc = loadSeries('BTC');
  const assets = universe.map((a) => [a, loadSeries(a)]);
  const steps = [];
  for (let k = 0; k < w.steps; k++) {
    const t = w.start_ms + (k + 1) * STEP_MS;
    const b = btc.get(t);
    const step = [];
    if (b !== undefined) {
      for (const [a, at] of assets) {
        const x = at.get(t);
        if (x !== undefined) {
          const o = (x.o * PBTC) / b.o, c = (x.c * PBTC) / b.c;
          step.push({ asset: a, t, o, h: (x.h * PBTC) / b.l, l: (x.l * PBTC) / b.h, c, v: 0n });
        }
      }
    }
    steps.push(step);
  }
  return { universe, steps };
}

// Exact replica of LedgerEngine.
export function replay(universe, steps, decide) {
  const qty = new Map(universe.map((a) => [a, 0n]));
  const latest = new Map();
  let btc = START;
  let trades = 0;
  const curve = [START];
  let pending = [];
  const equity = () => { let e = btc; for (const [a, q] of qty) if (q > 0n) e += value(q, latest.get(a)); return e; };
  const last = steps.length - 1;
  const log = [];
  steps.forEach((step, k) => {
    const opens = new Map(step.map((cd) => [cd.asset, cd.o]));
    for (const p of pending) {
      const open = opens.get(p.asset);
      if (open === undefined) { log.push({ k, asset: p.asset, kind: 'rejected', reason: 'no_candle' }); continue; }
      if (p.side === 'buy') {
        const q = (afterFee(p.amount) * QTY) / open;
        if (q === 0n) { log.push({ k, asset: p.asset, kind: 'rejected', reason: 'zero_qty' }); continue; }
        btc -= p.amount; qty.set(p.asset, qty.get(p.asset) + q); trades++;
        log.push({ k, asset: p.asset, kind: 'fill', side: 'buy', price: open, qty: q });
      } else {
        const gross = value(p.amount, open); const got = afterFee(gross);
        btc += got; qty.set(p.asset, qty.get(p.asset) - p.amount); trades++;
        log.push({ k, asset: p.asset, kind: 'fill', side: 'sell', price: open, qty: p.amount });
      }
    }
    pending = [];
    for (const cd of step) {
      latest.set(cd.asset, cd.c);
      const d = decide(k, cd, { btc, equity: equity(), qty, latest });
      if (d.action === 'hold') continue;
      if (k === last) { log.push({ k, asset: cd.asset, kind: 'rejected', reason: 'after_end' }); continue; }
      const want = (equity() * BigInt(d.pct)) / 100n;
      if (d.action === 'buy') {
        const waiting = pending.reduce((s, p) => (p.side === 'buy' ? s + p.amount : s), 0n);
        if (want > btc - waiting) { log.push({ k, asset: cd.asset, kind: 'rejected', reason: 'insufficient_btc' }); continue; }
        pending.push({ asset: cd.asset, side: 'buy', amount: want });
      } else {
        const selling = pending.reduce((s, p) => (p.side === 'sell' && p.asset === cd.asset ? s + p.amount : s), 0n);
        const left = qty.get(cd.asset) - selling;
        if (left <= 0n) { log.push({ k, asset: cd.asset, kind: 'rejected', reason: 'no_position' }); continue; }
        const q = (want * QTY) / cd.c;
        if (q === 0n) { log.push({ k, asset: cd.asset, kind: 'rejected', reason: 'zero_qty' }); continue; }
        pending.push({ asset: cd.asset, side: 'sell', amount: q >= left ? left : q });
      }
    }
    curve.push(equity());
  });
  for (const a of universe) {
    const q = qty.get(a);
    if (q > 0n) { const gross = value(q, latest.get(a)); btc += afterFee(gross); qty.set(a, 0n); }
  }
  curve.push(btc);
  return { final: btc, curve, trades, log };
}

// Exact scoreOf.
export function scoreOf(curve, trades) {
  let peak = curve[0], num = 1n, den = 1n;
  for (const e of curve) {
    if (e > peak) peak = e;
    if (e * den < num * peak) { num = e; den = peak; }
  }
  const final = curve[curve.length - 1];
  return { final, score: (final * num) / den, ddPpm: ((den - num) * 1_000_000n) / den, trades };
}

export function runBot(universe, steps, decide) {
  const r = replay(universe, steps, decide);
  const s = scoreOf(r.curve, r.trades);
  return { ...r, ...s };
}
