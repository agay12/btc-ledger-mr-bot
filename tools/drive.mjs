// Feed the practice window to a bot over the real line protocol and score its answers with the local simulator.
// Usage: node tools/drive.mjs <bot.ts-or-js>
import { spawn } from 'node:child_process';
import { loadSteps, replay, scoreOf } from './sim.mjs';

const bot = process.argv[2];
const { universe, steps } = await loadSteps();
const child = spawn('node', [bot], { stdio: ['pipe', 'pipe', 'inherit'] });
const decisions = [];
let buf = '';
child.stdout.on('data', (d) => { buf += d; });
const lines = [];
for (const step of steps) for (const cd of step) lines.push(cd);
let li = 0;
function pump() {
  while (li < lines.length && buf.includes('\n')) {
    const nl = buf.indexOf('\n');
    const out = buf.slice(0, nl); buf = buf.slice(nl + 1);
    decisions.push(out);
    li++;
    if (li < lines.length) {
      const c = lines[li];
      child.stdin.write(`{"asset":${JSON.stringify(c.asset)},"t":${c.t},"open":"${c.o}","high":"${c.h}","low":"${c.l}","close":"${c.c}","volume":"0"}\n`);
    } else child.stdin.end();
  }
}
child.stdout.on('data', pump);
child.stdin.write(`{"asset":${JSON.stringify(lines[0].asset)},"t":${lines[0].t},"open":"${lines[0].o}","high":"${lines[0].h}","low":"${lines[0].l}","close":"${lines[0].c}","volume":"0"}\n`);
child.on('exit', async (code) => {
  if (decisions.length !== lines.length) { console.error(`got ${decisions.length} decisions for ${lines.length} lines, exit ${code}`); process.exit(1); }
  let idx = 0;
  const parse = (s) => { try { const j = JSON.parse(s); return j && typeof j === 'object' ? j : { action: 'hold' }; } catch { return { action: 'hold' }; } };
  const r = await replay(universe, steps, () => parse(decisions[idx++]));
  const s = scoreOf(r.curve, r.trades);
  console.log('score', s.score.toString(), 'final', s.final.toString(), 'ddPpm', s.ddPpm.toString(), 'trades', s.trades);
});
