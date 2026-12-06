// Entry: u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4
// Strategy: short-horizon mean reversion on the BTC-quoted 15-minute candles.
//
// For each asset it keeps the last SMA_L = 8 closes. When the asset is not held and its close
// deviates below the 8-candle mean by more than 0.8% (a sharp dip), it buys 100% of total
// holdings. When it is held, it sells 100% when the close climbs back above the mean by more
// than 2.5% (reversion complete) or when the position is marked more than 2% under its entry
// (stop-loss). Otherwise hold. Everything is computed from the candle lines alone with exact
// BigInt price comparisons against fixed integer thresholds, so the two runs answer identically.
//
// Why mean reversion: on the practice window the momentum baseline churns away ~31% to fees
// (0.3% each way at 15-minute frequency), while the assets show strong one-to-three-step
// reversion after sharp dips. Few, large, selective trades keep the fee drag near zero and the
// drawdown shallow; the score is final BTC times (1 - worst drawdown), so both matter.
//
// The protocol (agent-fun/btc-ledger/v1): one JSON candle line in, exactly one decision line
// out, in lockstep; read until EOF then exit. Any line it cannot read is answered hold.

const STEP_MS = 15 * 60_000;

const SMA_L = 8; // mean-reversion lookback (candles)
const BUY_DEV = 80n; // buy when close is >= 0.8% below the SMA (80 of 10000)
const EXIT_DEV = 250n; // sell when close is > 2.5% above the SMA (250 of 10000)
const STOP = 200n; // sell when the position is marked >= 2% under its entry (200 of 10000)
const SCALE = 10000n;

const HOLD = { action: 'hold' } as const;

/** One asset's view: last closes (ring), whether it holds some, its entry open, pending order. */
interface AssetView {
  closes: bigint[];
  held: boolean;
  entryOpen: bigint | null;
  pending: { side: 'buy' | 'sell'; t: number } | null;
}

const views = new Map<string, AssetView>();

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' || !Number.isSafeInteger(t) ||
    typeof open !== 'string' || typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) || !/^[0-9]{1,20}$/.test(close)
  ) return HOLD;
  let v = views.get(asset);
  if (v === undefined) views.set(asset, (v = { closes: [], held: false, entryOpen: null, pending: null }));
  // An order decided on this asset's previous line filled at this candle's open only when this is the very next step.
  if (v.pending !== null && (t as number) === v.pending.t + STEP_MS) {
    if (v.pending.side === 'sell') { v.held = false; v.entryOpen = null; }
    else { v.held = true; }
  }
  v.pending = null;
  const o = BigInt(open);
  const k = BigInt(close);
  v.closes.push(k);
  if (v.closes.length > SMA_L) v.closes.shift();
  if (v.closes.length < SMA_L) return HOLD;
  // SMA of the last SMA_L closes, exact: sum * 10000 compared against close * L * 10000.
  let sum = 0n;
  for (const x of v.closes) sum += x;
  // Exact integer compares: dev = close/sma - 1 with sma = sum/L (exact rational).
  // buy  when dev < -0.008: k * SCALE * L < sum * (SCALE - 800)
  // exit when dev >  0.025: k * SCALE * L > sum * (SCALE + 2500)
  const L = BigInt(SMA_L);
  if (!v.held) {
    if (k * SCALE * L < sum * (SCALE - BUY_DEV)) {
      v.pending = { side: 'buy', t: t as number };
      v.entryOpen = o;
      return { action: 'buy', pct: 100 };
    }
    return HOLD;
  }
  // Held: reversion-complete exit, or stop-loss versus the entry open.
  const entry = v.entryOpen;
  const stopped = entry !== null && k * SCALE < entry * (SCALE - STOP);
  const aboveMean = k * SCALE * L > sum * (SCALE + EXIT_DEV);
  if (aboveMean || stopped) {
    v.pending = { side: 'sell', t: t as number };
    return { action: 'sell', pct: 100 };
  }
  return HOLD;
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
}
