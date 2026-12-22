// Usage: node tools/solve-puzzles.js puzzles.js [levelId]
// Prints the fewest shots for each level and the aiming room of each shot. MINPX (default 18) sets the room the par solution needs in screen pixels;
// ALTPX (default 5) is the room at which a shorter solution counts as a real shortcut (a shot that narrow is hard but players do find them). NOBANK=1 forbids wall bounces.
// Puzzle checker: finds the fewest shots that clear a level and the aiming room for each shot.
const fs = require('fs');
global.window = {};
eval(fs.readFileSync(process.env.PUZ || process.argv[2], 'utf8')); // defines window.PUZZLES
const LEVELS = window.PUZZLES.levels;
const only = process.argv[3];
const COLS = 9, R = 24, ROWH = R * Math.sqrt(3), WALL = 14, HUD = 48, HIT = 7, BR = R * 0.6;
const BW = COLS * 2 * R + R, W = BW + 2 * WALL, LEFT = WALL, RIGHT = WALL + BW, TOP = HUD + WALL;
const MAXROWS = 16;
const cellY = r => TOP + R + r * ROWH;
const DANGER_Y = cellY(MAXROWS - 1) - R;
const MIN_WINDOW = +(process.env.MINW || 3); // degrees, used unless MINPX is set
// Aiming room in screen pixels: how far a finger can slip, sideways, while releasing.
// The finger is taken to be halfway up the screen, so it sits RADIUS = SHOOT_Y - H/2 game
// units from the shooter, and an angle window of w radians is w * RADIUS * PX_PER_UNIT pixels
// along that circle. PX_PER_UNIT is a reference phone 390 CSS px wide (the game is 484 units
// wide). Both layouts are checked: short (no extra space) and tall (240 units extra).
// Default 18 px (about 3 mm on a typical phone). Set MINW=<degrees> to use the old angle check instead.
let MIN_PX = process.env.MINW ? null : +(process.env.MINPX || 18);
const ALT_PX = +(process.env.ALTPX || 5);
// Run fn with a different pixel threshold (used for the shortcut check).
function withPx(px, fn) { const keep = MIN_PX; MIN_PX = px; try { return fn(); } finally { MIN_PX = keep; } }
const PX_PER_UNIT = 390 / 484;
const LAYOUTS = [0, 240].map(extra => { const shootY = DANGER_Y + R + 70 + extra, h = shootY + 48; return { shootY, radiusPx: (shootY - h / 2) * PX_PER_UNIT }; });
const roomPx = (wDegShort, wDegTall) => Math.min(wDegShort * LAYOUTS[0].radiusPx, wDegTall * LAYOUTS[1].radiusPx) * Math.PI / 180;
const enough = (deg, px) => MIN_PX === null ? deg >= MIN_WINDOW : px >= MIN_PX;
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
const F = (n, d = 1) => { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return { n: n / g, d: d / g }; };
const eq = (a, b) => a.n === b.n && a.d === b.d;
const PLACE = '○';
const apply = (v, op, k) => op === '+' ? F(v.n + k * v.d, v.d) : op === '−' ? F(v.n - k * v.d, v.d) : op === '×' ? F(v.n * k, v.d) : F(v.n, v.d * k);
const fmt = f => (f.n < 0 ? '−' : '') + Math.abs(f.n) + (f.d === 1 ? '' : '/' + f.d);

function parse(lv) {
  const rows = lv.rows.map((line, r) => ({ shift: r % 2 === 1, cells: line.trim().split(/\s+/).map(t => t === '.' ? null : t.includes('/') ? F(+t.split('/')[0], +t.split('/')[1]) : F(+t)) }));
  // spare empty rows below, so new bubbles can stick under the lowest one
  while (rows.length < lv.rows.length + 2) rows.push({ shift: rows.length % 2 === 1, cells: Array(COLS).fill(null) });
  return rows;
}
const cellX = (rows, r, c) => LEFT + R + c * 2 * R + (rows[r].shift ? R : 0);
function neighbours(rows, r, c) {
  const out = [[r, c - 1], [r, c + 1]], shift = rows[r] ? rows[r].shift : r % 2 === 1;
  for (const rr of [r - 1, r + 1]) { if (shift) out.push([rr, c], [rr, c + 1]); else out.push([rr, c - 1], [rr, c]); }
  return out.filter(([a, b]) => a >= 0 && a < rows.length && b >= 0 && b < COLS);
}
function group(rows, r, c) {
  const v = rows[r].cells[c], seen = new Set([r + ',' + c]), out = [[r, c]], st = [[r, c]];
  while (st.length) { const [a, b] = st.pop(); for (const [x, y] of neighbours(rows, a, b)) { const w = rows[x].cells[y]; const k = x + ',' + y; if (!seen.has(k) && w && eq(w, v)) { seen.add(k); out.push([x, y]); st.push([x, y]); } } }
  return out;
}
function dropFloaters(rows) {
  const seen = new Set(), st = [];
  rows[0].cells.forEach((v, c) => { if (v) { seen.add('0,' + c); st.push([0, c]); } });
  while (st.length) { const [a, b] = st.pop(); for (const [x, y] of neighbours(rows, a, b)) { const k = x + ',' + y; if (!seen.has(k) && rows[x].cells[y]) { seen.add(k); st.push([x, y]); } } }
  rows.forEach((row, r) => row.cells.forEach((v, c) => { if (v && !seen.has(r + ',' + c)) row.cells[c] = null; }));
}
const clone = rows => rows.map(r => ({ shift: r.shift, cells: r.cells.slice() }));
const count = rows => rows.reduce((n, r) => n + r.cells.filter(Boolean).length, 0);
const keyOf = rows => rows.map(r => r.cells.map(v => v ? fmt(v) : '.').join(' ')).join('|');

// Which bubble each aim angle hits, and the widest run of angles for each bubble.
// Also where a new bubble would stick at each angle (nearest empty neighbour of the hit
// bubble, or the nearest empty top-row cell after hitting the ceiling), as in the game.
function snap(rows, hit, x, y) {
  const cand = hit === 'ceiling' ? rows[0].cells.map((v, c) => [0, c]).filter(([r, c]) => !rows[r].cells[c])
    : neighbours(rows, ...hit.split(',').map(Number)).filter(([r, c]) => !rows[r].cells[c]);
  let best = null, bd = Infinity;
  for (const [r, c] of cand) { const d = Math.hypot(x - cellX(rows, r, c), y - cellY(r)); if (d < bd) { bd = d; best = r + ',' + c; } }
  return best;
}
// Widest run of consecutive aim angles that give the same result. Keys of null are skipped.
function tracker(stepDeg) {
  const best = new Map(); let prev = null, run = 0;
  const flush = () => { if (prev !== null) { const w = run * stepDeg; if (!best.has(prev) || best.get(prev) < w) best.set(prev, w); } };
  return { best, add(k) { if (k === prev) run++; else { flush(); prev = k; run = 1; } }, end: flush };
}
function sweep(rows, shootY) {
  const shootX = W / 2, stepDeg = 0.2, ds = 3;
  // any: the shot reaches it, with or without a wall bounce. direct: without one.
  const hitAny = tracker(stepDeg), hitDirect = tracker(stepDeg), placeAny = tracker(stepDeg), placeDirect = tracker(stepDeg);
  const pts = [];
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < COLS; c++) if (rows[r].cells[c]) pts.push([cellX(rows, r, c), cellY(r), r + ',' + c]);
  const maxY = Math.max(...pts.map(p => p[1])) + R + HIT;
  const lim2 = (R + HIT) ** 2;
  for (let deg = -179; deg <= -1; deg += stepDeg) {
    const a = deg * Math.PI / 180;
    let x = shootX, y = shootY, vx = Math.cos(a) * ds, vy = Math.sin(a) * ds, hit = null, bounced = false;
    while (!hit) {
      x += vx; y += vy;
      if (x < LEFT + BR) { x = 2 * (LEFT + BR) - x; vx = Math.abs(vx); bounced = true; }
      if (x > RIGHT - BR) { x = 2 * (RIGHT - BR) - x; vx = -Math.abs(vx); bounced = true; }
      if (y < maxY) {
        let best = lim2;
        for (const p of pts) { const d = (x - p[0]) ** 2 + (y - p[1]) ** 2; if (d < best) { best = d; hit = p[2]; } }
      }
      if (!hit && y < TOP + HIT) hit = 'ceiling';
    }
    const h = hit === 'ceiling' ? null : hit, pc = snap(rows, hit, x, y);
    hitAny.add(h); hitDirect.add(bounced ? null : h);
    placeAny.add(pc); placeDirect.add(bounced ? null : pc);
  }
  for (const t of [hitAny, hitDirect, placeAny, placeDirect]) t.end();
  return { hitAny: hitAny.best, hitDirect: hitDirect.best, placeAny: placeAny.best, placeDirect: placeDirect.best };
}

// A target counts only if it has enough aiming room on both short and tall screens.
// bank: true when it can't be reached with enough room without bouncing off a wall.
// NOBANK=1 leaves banked targets out (to check whether a puzzle needs a bank shot).

function targets(rows) {
  const a = sweep(rows, LAYOUTS[0].shootY), b = sweep(rows, LAYOUTS[1].shootY);
  const list = (any, direct) => {
    const out = [];
    for (const [k, w] of a[any]) {
      const aDir = a[direct].get(k) || 0, bDir = b[direct].get(k) || 0, bAll = b[any].get(k) || 0;
      const dirDeg = Math.min(aDir, bDir), dirPx = roomPx(aDir, bDir);
      const bank = !enough(dirDeg, dirPx);
      if (process.env.NOBANK && bank) continue;
      out.push({ cell: k.split(',').map(Number), w: bank ? Math.min(w, bAll) : dirDeg, px: bank ? roomPx(w, bAll) : dirPx, bank });
    }
    return out;
  };
  const out = list('hitAny', 'hitDirect');
  out.place = list('placeAny', 'placeDirect');
  return out;
}

function shoot(rows, [r, c], op, k) {
  rows = clone(rows);
  // an operator changes the hit bubble and every equal bubble touching it
  if (op === PLACE) rows[r].cells[c] = F(k);
  else if (op === '÷' && k === 0) {
    // dividing by zero bursts the hit group, as in the game's puzzle mode
    for (const [x, y] of group(rows, r, c)) rows[x].cells[y] = null;
    dropFloaters(rows);
    return rows;
  }
  else { const v = apply(rows[r].cells[c], op, k); for (const [x, y] of group(rows, r, c)) rows[x].cells[y] = v; }
  if (r === rows.length - 1) rows.push({ shift: rows.length % 2 === 1, cells: Array(COLS).fill(null) });
  const g = group(rows, r, c);
  if (g.length >= 3) { for (const [x, y] of g) rows[x].cells[y] = null; dropFloaters(rows); }
  return rows;
}

const parseQ = q => q.map(t => ({ op: t[0], k: +t.slice(1) }));
// skip: the player may also throw the current bullet away at no cost (used to find filler shots).
function solve(lv, maxShots, skip = false) {
  const rows0 = parse(lv);
  const ops0 = parseQ(lv.queue).map(b => b.op), nums0 = parseQ(lv.queue).map(b => b.k);
  const tcache = new Map();
  const T = rows => { const k = keyOf(rows); if (!tcache.has(k)) tcache.set(k, targets(rows)); return tcache.get(k); };
  let best = null;
  const failed = new Set();
  const shots = path => path.reduce((n, p) => n + (p.startsWith('skip') ? 0 : 1), 0);
  function dfs(rows, i, ops, nums, path, limit) {
    if (!count(rows)) { best = path; return true; }
    if (i >= ops.length || shots(path) >= limit) return false;
    if (count(rows) < 3) return false;
    const fk = keyOf(rows) + '#' + ops.slice(i).join('') + '#' + nums.slice(i).join(',') + '#' + (limit - shots(path));
    if (failed.has(fk)) return false;
    const ok = dfs2(rows, i, ops, nums, path, limit);
    if (!ok) failed.add(fk);
    return ok;
  }
  function dfs2(rows, i, ops, nums, path, limit) {
    for (const so of [0, 1]) for (const sn of [0, 1]) {
      if ((so || sn) && i + 1 >= ops.length) continue;
      const o = ops.slice(), n = nums.slice();
      if (so) [o[i], o[i + 1]] = [o[i + 1], o[i]];
      if (sn) [n[i], n[i + 1]] = [n[i + 1], n[i]];
      if (skip && dfs(rows, i + 1, o, n, path.concat([`skip ${so ? 'swapOp ' : ''}${sn ? 'swapNum ' : ''}${o[i]}${n[i]}`]), limit)) return true;
      const ts = T(rows);
      for (const t of o[i] === PLACE ? ts.place : ts) {
        if (!enough(t.w, t.px)) continue;
        const nr = shoot(rows, t.cell, o[i], n[i]);
        const v = rows[t.cell[0]].cells[t.cell[1]];
        const what = o[i] === PLACE ? `new ${n[i]}` : `${fmt(v)}${o[i]}${n[i]}`;
        if (dfs(nr, i + 1, o, n, path.concat([`${so ? 'swapOp ' : ''}${sn ? 'swapNum ' : ''}${what}@${t.cell} (${t.w.toFixed(1)}° ${t.px.toFixed(0)}px${t.bank ? ' bank' : ''})`]), limit)) return true;
      }
    }
    return false;
  }
  for (let limit = 1; limit <= maxShots; limit++) if (dfs(rows0, 0, ops0, nums0, [], limit)) return { par: limit, path: best };
  // (with skip, par counts real shots only)
  return null;
}

// A level is right when a par solution exists with comfortable aiming and nothing shorter exists even with tight (ALT_PX) aiming.
const shortcut = lv => lv.par > 1 ? withPx(ALT_PX, () => solve(lv, lv.par - 1)) : null;
// A filler shot is one that only moves the queue along. If throwing bullets away for free
// allows a clear in fewer real shots, some par solution step is filler.
const filler = lv => lv.par > 1 ? withPx(ALT_PX, () => solve(lv, lv.par - 1, true)) : null;
module.exports = { filler, shortcut, withPx, ALT_PX, enough, LAYOUTS, LEVELS, parse, targets, fmt, solve, shoot, count, group, neighbours, F, eq, apply, PLACE, keyOf };
if (require.main === module) for (const lv of LEVELS) {
  if (only && lv.id !== only) continue;
  const t0 = Date.now();
  const r = solve(lv, Math.min(4, lv.queue.length));
  const sc = r && r.par === lv.par ? shortcut(lv) : null;
  const fl = r && r.par === lv.par && !sc && !process.env.NOFILLER ? filler(lv) : null;
  const note = r ? (r.par !== lv.par ? `PAR MISMATCH (data ${lv.par})` : sc ? `SHORTCUT in ${sc.par} with ${ALT_PX}px aiming: ${sc.path.join(' ; ')}` : fl ? `FILLER: ${fl.par} real shots with free skips: ${fl.path.join(' ; ')}` : 'OK') : 'UNSOLVABLE';
  console.log(`${lv.id} par ${r ? r.par : '-'} ${note}  [${((Date.now() - t0) / 1000).toFixed(1)}s]`);
  if (r) r.path.forEach(s => console.log('   ', s));
}
