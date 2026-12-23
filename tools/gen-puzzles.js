// Puzzle generator: random board, planted solution, then the solver checks par.
// usage: GROUP=A|B|C SHOTS=n SEED=.. COUNT=.. [VARIETY=1 MINB=n] node gen.js
// VARIETY=1: no operator or number more than twice in the queue, at least 3 operators; MINB: fewest bubbles.
process.env.PUZ = process.env.PUZ || require('path').join(__dirname, '..', 'puzzles.js');
const S = require('./solve-puzzles.js');
const { parse, targets, fmt, solve, shoot, count, group, neighbours, F, eq, apply, PLACE } = S;
const GROUP = process.env.GROUP || 'A', N = +(process.env.SHOTS || 3), COUNT = +(process.env.COUNT || 50);
let seed = +(process.env.SEED || 1);
const rand = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rnd = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = a => a[Math.floor(rand() * a.length)];
const OPS = { A: ['+', '−', PLACE], B: ['+', '−', '×', PLACE], C: ['+', '−', '×', '÷', PLACE] }[GROUP];
const MUST = { A: null, B: '×', C: '÷' }[GROUP];
const range = op => op === PLACE ? [1, 9] : op === '+' || op === '−' ? [1, 5] : [2, 4];
function operandFor(op, from, to) {
  for (let k = range(op)[0]; k <= range(op)[1]; k++) if (op !== PLACE && eq(apply(from, op, k), to)) return k;
  return null;
}
const fstr = v => v.d === 1 ? String(v.n) : v.n + '/' + v.d;
function randValue() {
  if (GROUP === 'C' && rand() < 0.25) return pick([F(1, 2), F(3, 2), F(1, 3), F(2, 3), F(1, 4)]);
  if (GROUP !== 'A' && rand() < 0.3) return F(pick([6, 8, 9, 10, 12, 4, 2]));
  return F(rnd(1, 9));
}
function makeBoard() {
  const nrows = rnd(3, 5), target = rnd(9, 14);
  const rows = Array.from({ length: nrows }, (_, r) => ({ shift: r % 2 === 1, cells: Array(9).fill(null) }));
  const cells = [];
  const nAnch = rnd(1, 3);
  for (let i = 0; i < nAnch; i++) { const c = rnd(1, 7); if (!rows[0].cells[c]) { rows[0].cells[c] = true; cells.push([0, c]); } }
  let guard = 0;
  while (cells.length < target && guard++ < 500) {
    const [r, c] = pick(cells);
    const ns = neighbours(rows, r, c).filter(([a, b]) => !rows[a].cells[b] && (a > 0 || rand() < 0.3) && b >= 1 && b <= 7);
    if (!ns.length) continue;
    const n = pick(ns); rows[n[0]].cells[n[1]] = true; cells.push(n);
  }
  // values: no group of 3 to begin with; encourage pairs
  for (const [r, c] of cells) rows[r].cells[c] = null;
  for (const [r, c] of cells) {
    for (let t = 0; t < 30; t++) {
      const nb = neighbours(rows, r, c).map(([a, b]) => rows[a].cells[b]).filter(Boolean);
      const v = nb.length && rand() < 0.35 ? { ...pick(nb) } : randValue();
      rows[r].cells[c] = v;
      if (group(rows, r, c).length < 3) break;
      rows[r].cells[c] = null;
    }
    if (!rows[r].cells[c]) return null;
  }
  while (rows.length < nrows + 2) rows.push({ shift: rows.length % 2 === 1, cells: Array(9).fill(null) });
  return rows;
}
function moves(rows) {
  const T = targets(rows), pops = [], setups = [];
  for (const t of T) {
    if (!S.enough(t.w, t.px)) continue;
    const [r, c] = t.cell, v = rows[r].cells[c];
    for (const [a, b] of neighbours(rows, r, c)) {
      const w = rows[a].cells[b]; if (!w || eq(w, v)) continue;
      const size = group(rows, a, b).length, own = group(rows, r, c).length; // the hit bubble's whole group changes
      for (const op of OPS) { const k = operandFor(op, v, w); if (k !== null) (size + own >= 3 ? pops : setups).push({ cell: t.cell, op, k, bank: t.bank }); }
    }
  }
  for (const t of T.place) {
    if (!S.enough(t.w, t.px) || !OPS.includes(PLACE)) continue;
    const [r, c] = t.cell;
    for (const [a, b] of neighbours(rows, r, c)) {
      const w = rows[a].cells[b]; if (!w || w.d !== 1 || w.n < 1 || w.n > 9) continue;
      const size = group(rows, a, b).length;
      (size + 1 >= 3 ? pops : setups).push({ cell: t.cell, op: PLACE, k: w.n, bank: t.bank });
    }
  }
  return { pops, setups };
}
function plant(rows) {
  const seq = [];
  for (let i = 0; i < N; i++) {
    const { pops, setups } = moves(rows);
    const left = N - i;
    let m;
    const pref = a => { const mm = MUST ? a.filter(x => x.op === MUST) : []; return mm.length && rand() < 0.7 ? pick(mm) : pick(a); };
    if (left > 1 && setups.length && rand() < 0.45) m = pref(setups); else if (pops.length) m = pref(pops); else return null;
    seq.push(m); rows = shoot(rows, m.cell, m.op, m.k);
    if (!count(rows)) return seq.length === N ? seq : null;
  }
  return null;
}
const out = [];
for (let tries = 0; out.length < COUNT && tries < COUNT * 400; tries++) {
  const rows = makeBoard(); if (!rows) continue;
  const nb = count(rows); if (nb < 8) continue;
  const seq = plant(rows); if (!seq) continue;
  if (MUST && !seq.some(m => m.op === MUST)) continue;
  const ops = seq.map(m => m.op), nums = seq.map(m => m.k);
  for (let i = 0; i < 2; i++) {
    // with VARIETY, the two spare bullets favour operators and numbers not used yet
    let op = pick(OPS), k;
    if (process.env.VARIETY) { const fresh = OPS.filter(o => !ops.includes(o)); if (fresh.length) op = pick(fresh); else op = pick(OPS.filter(o => ops.filter(x => x === o).length < 2)) || op; }
    const [a, b] = range(op); k = rnd(a, Math.min(b, 6));
    if (process.env.VARIETY) for (let t = 0; t < 10 && nums.filter(x => x === k).length >= 2; t++) k = rnd(a, Math.min(b, 6));
    ops.push(op); nums.push(k);
  }
  const okPair = (op, k) => k >= range(op)[0] && k <= range(op)[1];
  for (const arr of [ops, nums]) for (let i = 0; i + 1 < N; i++) {
    if (rand() >= 0.35 || arr[i] === arr[i + 1]) continue;
    [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
    if (okPair(ops[i], nums[i]) && okPair(ops[i + 1], nums[i + 1])) i++; else [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
  }
  const lv = { rows: rows.slice(0, rows.findLastIndex(r => r.cells.some(Boolean)) + 1).map(r => r.cells.map(v => v ? fstr(v) : '.').join(' ')), queue: ops.map((o, i) => o + nums[i]) };
  if (process.env.VARIETY) {
    const cnt = a => a.reduce((m, x) => (m[x] = (m[x] || 0) + 1, m), {});
    if (Math.max(...Object.values(cnt(ops))) > 2 || Math.max(...Object.values(cnt(nums))) > 2 || new Set(ops).size < 3) continue;
    if (nb < +(process.env.MINB || 0)) continue;
  }
  const r1 = solve(lv, N); if (!r1 || r1.par !== N) continue;
  if (S.shortcut({ ...lv, par: N })) continue; // no shorter clear, even with tight aiming
  if (S.filler({ ...lv, par: N })) continue; // every shot matters: free skips don't help
  process.env.NOBANK = '1'; const r2 = solve(lv, N + 1); delete process.env.NOBANK;
  const needBank = !r2 || r2.par > N;
  out.push(1);
  console.log(JSON.stringify({ rows: lv.rows, queue: lv.queue, par: r1.par, nb, needBank, path: r1.path }));
}
