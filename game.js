// Arithmajig: arithmetic bubble shooter prototype.
{
// ---------- Settings (step 2 will expose these in a panel) ----------
const CONFIG = {
  cols: 9,            // bubbles per row
  startRows: 6,       // rows filled at the start of each level
  maxRows: 16,        // a bubble in the last row ends the game
  startMax: 6,        // starting values are 1..startMax on level 1
  startMaxCap: 10,    // ...rising by 1 every startMaxEvery levels up to this
  startMaxEvery: 2,
  // With ÷ in play, some new bubbles are fractions: halves from the level where 8s first
  // appear, then thirds and quarters every fractionEvery levels after that.
  // Negatives and fractions ease in: each new board gets one pair of each kind in play, and
  // the chance for any other new bubble (and for a shot's number) rises linearly from the
  // *StartChance values when the kind first appears to the full values at altFullLevel.
  altFullLevel: 30,
  fractionChance: 0.2,
  fractionStartChance: 0.01,
  // With negatives on, some new bubbles are negative from level negativeFrom, down to
  // −(level) and at most −negativeMax.
  negativeFrom: 3,        // zeros appear here; −1 the level after, and so on
  negativeChance: 0.15,
  negativeStartChance: 0.01,
  negativeMax: 9,
  altOperandChance: 0.25, // share of shots carrying a negative or fractional number by altFullLevel
  altOperandStartChance: 0.05,
  fractionStartValue: 8,
  fractionEvery: 2,
  fractionDens: [2, 3, 4], // capped at 4: ×/÷ only go up to 4, so a fifth could never become whole
  overload: 40,       // a numerator or denominator past this makes the bubble explode
  ops: ['+', '−', '×', '÷', '○'], // all shots; the toggles choose which are in play (○ = new bubble)
  defaultOps: ['+', '−', '×', '÷'], // on for a fresh game; ○ turns on by itself when the rest are off
  maxAdd: 5,          // + and − operands are 1..maxAdd
  maxMul: 4,          // × and ÷ operands are 2..maxMul (×1 and ÷1 would change nothing)
  matchSize: 3,       // equal touching bubbles needed to pop
  pushEvery: 6,       // shots between new rows
  helpfulChance: 0.8, // chance a new bullet can change a bubble to match a neighbour
  goalBase: 500,      // points needed for level 1
  goalStep: 200,      // extra points needed per level
  popPoints: 10,      // per popped bubble
  dropPoints: 20,     // per bubble that falls after a pop
  maxCombo: 5,        // highest combo multiplier
  clearBonus: 100,    // emptying the board mid-level (it refills)
  victoryPoints: 10,  // per bubble left when the level is won
};
const OP_COLOR = { '+': '#22b86a', '−': '#2f86ff', '×': '#ff7a2f', '÷': '#a352ff', '○': '#e5486f' };
const PLACE = '○'; // the "new bubble" shot: places a bubble worth k where it lands
const isPlacer = b => !!b && (!!b.num || b.op === PLACE);
const placeVal = b => b.num ? b.num : K(b.k);

// ---------- Exact fractions ----------
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
const F = (n, d = 1) => { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return { n: n / g, d: d / g }; };
const eq = (a, b) => a.n === b.n && a.d === b.d;
const key = f => f.n + '/' + f.d;
// Shot numbers (k) are plain integers, or {n, d} fractions for negative and fractional
// operands. K() turns either into a fraction.
const K = k => typeof k === 'number' ? F(k) : F(k.n, k.d);
const kNorm = f => f.d === 1 ? f.n : { n: f.n, d: f.d }; // store whole numbers as plain integers
const kEq = (a, b) => eq(K(a), K(b));
const kKey = k => key(K(k));
const apply = (v, op, k) => {
  const q = K(k);
  switch (op) {
    case '+': return F(v.n * q.d + q.n * v.d, v.d * q.d);
    case '−': return F(v.n * q.d - q.n * v.d, v.d * q.d);
    case '×': return F(v.n * q.n, v.d * q.d);
    case '÷': return F(v.n * q.d, v.d * q.n);
  }
};
const fmt = f => (f.n < 0 ? '−' : '') + Math.abs(f.n) + (f.d === 1 ? '' : '/' + f.d);
const fmtOperand = f => f.n < 0 || f.d !== 1 ? '(' + fmt(f) + ')' : fmt(f);

// ---------- Geometry ----------
const R = 24, ROWH = R * Math.sqrt(3);
const BR = R * 0.6;      // drawn bullet size, also used for wall bounces
const HIT = 7;           // bullet's hit radius against bubbles (small = easier to thread gaps)
const WALL = 14;         // wall thickness on the sides and ceiling
const BW = CONFIG.cols * 2 * R + R;
const W = BW + 2 * WALL;
const HUD = 48;          // score / level / new-row strip across the top of the canvas
const LEFT = WALL, RIGHT = WALL + BW, TOP = HUD + WALL;
const cellY = r => TOP + R + r * ROWH;
const DANGER_Y = cellY(CONFIG.maxRows - 1) - R;
// The space between the red line and the shooter grows on tall screens (phones held upright)
// so the game fills the screen; the well itself, and so the difficulty, stays the same.
const BASE_GAP = 70, MAX_EXTRA = 240;
let SHOOT_Y, H, NEXT_Y;
const SHOOT_X = W / 2;
const SPEED = 950;
const NEXT_X = SHOOT_X + 76, NEXT_OP_X = SHOOT_X - 76; // next number (right) and next operator (left); tap to swap
function setExtra(extra) {
  SHOOT_Y = DANGER_Y + R + BASE_GAP + extra;
  H = SHOOT_Y + 48;
  NEXT_Y = SHOOT_Y + 12;
}
setExtra(0);

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const dpr = Math.min(window.devicePixelRatio || 1, 3);
let PX = 0; // canvas pixels per game unit; set by fit() to match the on-screen size

const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const FONT = '"Baloo 2", system-ui, sans-serif';
const sfx = (name, ...args) => window.Sound && window.Sound[name](...args);

// ---------- State (plain JSON so it survives a page reload) ----------
let S;
const cellX = (r, c) => LEFT + R + c * 2 * R + (S.rows[r].shift ? R : 0);
const goalFor = level => CONFIG.goalBase + CONFIG.goalStep * (level - 1);

function neighbours(r, c) {
  const out = [[r, c - 1], [r, c + 1]];
  const shift = S.rows[r].shift;
  for (const rr of [r - 1, r + 1]) {
    if (shift) out.push([rr, c], [rr, c + 1]); else out.push([rr, c - 1], [rr, c]);
  }
  return out.filter(([a, b]) => a >= 0 && a < CONFIG.maxRows && b >= 0 && b < CONFIG.cols);
}
const at = (r, c) => S.rows[r].cells[c];

function eachBubble(fn) {
  S.rows.forEach((row, r) => row.cells.forEach((v, c) => { if (v) fn(r, c, v); }));
}

function group(r, c, v) {
  const seen = new Set([r + ',' + c]), out = [[r, c]], stack = [[r, c]];
  while (stack.length) {
    const [a, b] = stack.pop();
    for (const [x, y] of neighbours(a, b)) {
      const k = x + ',' + y, w = at(x, y);
      if (!seen.has(k) && w && eq(w, v)) { seen.add(k); out.push([x, y]); stack.push([x, y]); }
    }
  }
  return out;
}

const startMaxFor = level => Math.min(CONFIG.startMaxCap, CONFIG.startMax + Math.floor((level - 1) / CONFIG.startMaxEvery));
// Negatives and fractions have their own toggles in Options. They follow − and ÷ unless
// the player changes them.
const numsOn = kind => !!(S && S.mode !== 'puzzle' && (S[kind] ?? (S.ops || []).includes(kind === 'neg' ? '−' : '÷')));
// How far below zero values can go: 0 (zeros only) on the first level, then one lower each
// level down to −negativeMax. −1 when negatives are not in play.
function negMaxFor(level) {
  return numsOn('neg') && level >= CONFIG.negativeFrom ? Math.min(CONFIG.negativeMax, level - CONFIG.negativeFrom) : -1;
}
function fractionFrom() {
  let first = 1;
  while (startMaxFor(first) < CONFIG.fractionStartValue && first < 99) first++;
  return first;
}
// 0 on the level a kind first appears, 1 from altFullLevel on.
const ramp = (level, from) => Math.max(0, Math.min(1, (level - from) / Math.max(1, CONFIG.altFullLevel - from)));
const lerp = (a, b, t) => a + (b - a) * t;
const negChance = level => lerp(CONFIG.negativeStartChance, CONFIG.negativeChance, ramp(level, CONFIG.negativeFrom));
const fracChance = level => lerp(CONFIG.fractionStartChance, CONFIG.fractionChance, ramp(level, fractionFrom()));
function altOperandChance(level) {
  const t = Math.max(negMaxFor(level) >= 0 ? ramp(level, CONFIG.negativeFrom) : 0, fractionDensFor(level).length ? ramp(level, fractionFrom()) : 0);
  return lerp(CONFIG.altOperandStartChance, CONFIG.altOperandChance, t);
}
function randomFraction(dens) {
  // a real fraction below 2, e.g. 1/2, 3/2, 2/3, 5/4
  const d = pick(dens);
  let n; do n = rnd(1, 2 * d - 1); while (n % d === 0);
  return F(n, d);
}
function fractionDensFor(level) {
  if (!numsOn('frac')) return [];
  const first = fractionFrom();
  if (level < first) return [];
  return CONFIG.fractionDens.slice(0, 1 + Math.floor((level - first) / CONFIG.fractionEvery));
}
function randomValue() {
  const level = S.level || 1, dens = fractionDensFor(level), neg = negMaxFor(level);
  if (neg >= 0 && Math.random() < negChance(level)) return F(-rnd(0, neg) || 0);
  if (dens.length && Math.random() < fracChance(level)) return randomFraction(dens);
  return F(rnd(1, startMaxFor(level)));
}
const overloaded = v => Math.abs(v.n) > CONFIG.overload || v.d > CONFIG.overload;

function makeRow(shift, filled) {
  const cells = Array(CONFIG.cols).fill(null);
  if (filled) for (let c = 0; c < CONFIG.cols; c++) cells[c] = randomValue();
  return { shift, cells };
}

// Copy some neighbour values so small clusters form,
// but never leave a group that is already big enough to pop.
function seedClusters(r) {
  for (let c = 0; c < CONFIG.cols; c++) {
    if (!at(r, c)) continue;
    if (Math.random() < 0.35) {
      const ns = neighbours(r, c).map(([a, b]) => at(a, b)).filter(Boolean);
      if (ns.length) S.rows[r].cells[c] = { ...pick(ns) };
    }
    let tries = 0;
    while (group(r, c, at(r, c)).length >= CONFIG.matchSize && tries++ < 20) S.rows[r].cells[c] = randomValue();
  }
}

function fillBoard() {
  S.rows = [];
  for (let r = 0; r < CONFIG.maxRows; r++) S.rows.push(makeRow(r % 2 === 1, false));
  for (let r = 0; r < CONFIG.startRows; r++) {
    S.rows[r] = makeRow(r % 2 === 1, true);
    seedClusters(r);
  }
  // one guaranteed pair of each special kind in play, so it shows up even while rare
  const level = S.level || 1, neg = negMaxFor(level), dens = fractionDensFor(level);
  if (neg >= 0) seedPair(() => F(-rnd(0, neg) || 0));
  if (dens.length) seedPair(() => randomFraction(dens));
}
function seedPair(make) {
  for (let tries = 0; tries < 40; tries++) {
    const r = rnd(1, CONFIG.startRows - 1), c = rnd(0, CONFIG.cols - 1);
    const ns = neighbours(r, c).filter(([a, b]) => a < CONFIG.startRows && at(a, b));
    if (!at(r, c) || !ns.length) continue;
    const [a, b] = pick(ns), v = make(), old = [at(r, c), at(a, b)];
    S.rows[r].cells[c] = { ...v }; S.rows[a].cells[b] = { ...v };
    if (group(r, c, v).length < CONFIG.matchSize) return;
    S.rows[r].cells[c] = old[0]; S.rows[a].cells[b] = old[1];
  }
}

const freshStats = () => ({ shots: 0, hits: 0, groups: 0, popped: 0, dropped: 0, biggest: 0, bestCombo: 0, bonus: 0, start: Date.now(), time: 0 });

function startLevel(level) {
  S.level = level;
  reachLevel(level);
  S.goal = goalFor(level);
  S.levelScore = 0;
  S.combo = 0;
  S.shotsLeft = CONFIG.pushEvery;
  S.stats = freshStats();
  S.eq = null; S.over = null;
  fillBoard();
  S.cur = firstBullet();
  S.next = makeNext(S.cur);
  shot = null;
  fx.push({ kind: 'banner', text: 'Level ' + level, t: 0 });
  hintOn = true;
  ui();
}

function newGame(start = 1) {
  const from = S && S.mode !== 'puzzle' && S.ops ? S : arcadeS && arcadeS.ops ? arcadeS : null;
  const ops = from ? from.ops : [...CONFIG.defaultOps];
  S = { rows: [], score: 0, ops, start };
  if (from) { if (from.neg != null) S.neg = from.neg; if (from.frac != null) S.frac = from.frac; }
  fx.length = 0;
  startLevel(start);
}

// ---------- Bullets ----------
function operandFor(op, from, to) {
  // Operand that turns `from` into `to` with `op`, or null if it isn't an allowed bullet.
  let q;
  if (op === '+') q = F(to.n * from.d - from.n * to.d, to.d * from.d);
  else if (op === '−') q = F(from.n * to.d - to.n * from.d, to.d * from.d);
  else {
    if (from.n === 0 || to.n === 0) return null;
    q = op === '×' ? F(to.n * from.d, to.d * from.n) : F(from.n * to.d, from.d * to.n);
  }
  return inRange(op, q) ? kNorm(q) : null;
}

// Every number a shot with this operator may carry at the current level.
// Whole numbers always; negatives and unit fractions (1/2, 1/3, 1/4) once they are in play.
const operandCache = new Map();
function operands(op) {
  const level = S.level || 1, neg = negMaxFor(level), dens = fractionDensFor(level);
  const ck = op + level + ':' + neg + ':' + dens.join();
  if (!operandCache.has(ck)) operandCache.set(ck, buildOperands(op, level, neg, dens));
  return operandCache.get(ck);
}
function buildOperands(op, level, neg, dens) {
  const base = [], extra = [];
  if (op === PLACE) {
    for (let k = 1; k <= startMaxFor(level); k++) base.push(k);
    for (let k = 0; k <= neg; k++) extra.push(-k || 0); // 0, −1, −2, ... (only ○ can carry a 0)
    for (const d of dens) for (let n = 1; n < 2 * d; n++) if (n % d) extra.push({ n, d });
  } else if (op === '+' || op === '−') {
    for (let k = 1; k <= CONFIG.maxAdd; k++) base.push(k);
    for (let k = 1; k <= Math.min(neg, CONFIG.maxAdd); k++) extra.push(-k);
    for (const d of dens) extra.push({ n: 1, d });
  } else {
    for (let k = 2; k <= CONFIG.maxMul; k++) base.push(k);
    if (neg >= 1) for (let k = 1; k <= CONFIG.maxMul; k++) extra.push(-k); // ×−1 flips a sign
    for (const d of dens) extra.push({ n: 1, d });
  }
  const all = [...base, ...extra];
  return { base, extra, all, keys: new Set(all.map(kKey)) };
}

function randomBullet() {
  if (!S.ops.length) return { num: randomValue() };
  const op = pick(S.ops), { base, extra } = operands(op);
  return { op, k: extra.length && Math.random() < altOperandChance(S.level || 1) ? pick(extra) : pick(base) };
}

const same = (a, b) => !!(a && b) && (a.num || b.num ? !!(a.num && b.num) && eq(a.num, b.num) : a.op === b.op && kEq(a.k, b.k));

// A helpful bullet turns an exposed bubble into the value of a neighbouring group.
// Bullets that would complete a pop are preferred over ones that only make a pair.
// `avoid` is the current bullet: the next one is never identical to it.
// Bullets that would change an exposed bubble into a neighbouring group's value.
// pops: would complete a pop; pairs: would only make a pair.
function helpful() {
  const pops = [], pairs = [];
  eachBubble((r, c, v) => {
    const ns = neighbours(r, c);
    if (!ns.some(([a, b]) => !at(a, b))) return; // buried: can't be hit directly
    const byValue = new Map();
    for (const [a, b] of ns) {
      const w = at(a, b);
      if (!w || eq(w, v)) continue;
      const k = key(w);
      if (!byValue.has(k)) byValue.set(k, { w, cells: new Set() });
      for (const [x, y] of group(a, b, w)) byValue.get(k).cells.add(x + ',' + y);
    }
    for (const { w, cells } of byValue.values()) {
      const own = group(r, c, v).length; // the whole group changes together
      for (const op of S.ops) {
        if (op === PLACE) continue;
        const k = operandFor(op, v, w);
        if (k !== null) (cells.size + own >= CONFIG.matchSize ? pops : pairs).push({ op, k });
      }
    }
    // a new bubble of the same value next to this one
    if (S.ops.includes(PLACE) && inRange(PLACE, v)) {
      (group(r, c, v).length + 1 >= CONFIG.matchSize ? pops : pairs).push({ op: PLACE, k: kNorm(v) });
    }
  });
  return { pops, pairs };
}

// A single bullet: used for the first bullet of a level and for plain matching mode.
// `avoid` is never returned.
function makeBullet(avoid) {
  const ok = b => !same(b, avoid);
  const fallback = () => { let b; do b = randomBullet(); while (!ok(b)); return b; };
  if (!S.ops.length) return numberBullet(ok, fallback);
  if (Math.random() >= CONFIG.helpfulChance) return fallback();
  const h = helpful(), pops = h.pops.filter(ok), pairs = h.pairs.filter(ok);
  if (pops.length && (Math.random() < 0.8 || !pairs.length)) return pick(pops);
  if (pairs.length) return pick(pairs);
  return fallback();
}

// The next operator and next number are separate and each can be swapped into the
// current bullet on its own, giving four combinations. Both differ from the current
// ones where possible, and every combination stays within its operator's range.
const inRange = (op, k) => operands(op).keys.has(kKey(k));
const hasDistinctOp = cur => S.ops.some(o => o !== cur.op && inRange(o, cur.k));

function makeNext(cur) {
  if (!S.ops.length || cur.num) return makeBullet(cur);
  const others = S.ops.filter(o => o !== cur.op && inRange(o, cur.k));
  const opChoices = others.length ? others : [cur.op];
  const { pops, pairs } = helpful();
  const ids = new Map();
  pairs.forEach(b => ids.set(b.op + kKey(b.k), 1));
  pops.forEach(b => ids.set(b.op + kKey(b.k), 3));
  const opts = [];
  for (const op of opChoices) {
    const { base, all } = operands(op);
    for (const k of all) {
      if (kEq(k, cur.k) || !inRange(cur.op, k)) continue;
      let score = 0;
      for (const o of [cur.op, op]) for (const kk of [cur.k, k]) score += ids.get(o + kKey(kk)) || 0;
      opts.push({ op, k, score, alt: !base.includes(k) });
    }
  }
  if (!opts.length) return { op: opChoices[0], k: cur.k };
  const best = Math.max(...opts.map(o => o.score));
  const top = opts.filter(o => o.score > 0 && o.score >= best - 1);
  // otherwise random, with negative and fractional numbers only some of the time
  const altP = altOperandChance(S.level || 1), useAlt = Math.random() < altP;
  const alts = opts.filter(o => o.alt), plain = opts.filter(o => !o.alt);
  const topPlain = top.filter(o => !o.alt), topPick = useAlt || !topPlain.length ? top : topPlain;
  const p = top.length && Math.random() < CONFIG.helpfulChance ? pick(topPick)
    : alts.length && (!plain.length || useAlt) ? pick(alts) : pick(plain);
  return { op: p.op, k: p.k };
}

// First bullet of a level: prefer one whose number also fits another operator,
// so the next operator can differ from it.
function firstBullet() {
  let b = makeBullet();
  for (let i = 0; i < 20 && !b.num && !hasDistinctOp(b) && S.ops.length > 1; i++) b = makeBullet();
  return b;
}

// With every operator turned off the game becomes plain matching: you shoot numbered
// bubbles that stick to the board, picked from the values already on it.
function numberBullet(ok, fallback) {
  const vals = [];
  eachBubble((r, c, v) => { if (neighbours(r, c).some(([a, b]) => !at(a, b)) && ok({ num: v })) vals.push(v); });
  return vals.length ? { num: { ...pick(vals) } } : fallback();
}

const bulletLabel = b => b.num ? fmt(b.num) : b.op === PLACE ? 'new ' + fmt(K(b.k)) : b.op + fmtOperand(K(b.k));
const hitRadius = () => HIT; // number bubbles use the same small hit radius as operator bullets

// ---------- Shooting ----------
// Start-of-level hint: glowing aim area and "drag to aim" text until the player starts aiming.
let hintOn = false, hintA = 0, hintClock = 0;
// Cancel tip: after holding an aim for a second, say how to cancel, until the player has cancelled once.
let aimStart = 0, cancelLearned = false;
try { cancelLearned = localStorage.getItem('arithmajig-cancel-tip') === '1'; } catch (e) {}
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
let aim = -Math.PI / 2, shot = null, aiming = false, below = false, pointerType = null, clock = 0, shake = 0;
const fx = [];

function clampAim(a) {
  const min = -Math.PI + 0.1, max = -0.1;
  if (a > 0) return a > Math.PI / 2 ? min : max; // pointer below the shooter
  return Math.max(min, Math.min(max, a));
}

function toCanvas(e) {
  const b = cv.getBoundingClientRect();
  return { x: (e.clientX - b.left) * W / b.width, y: (e.clientY - b.top) * H / b.height };
}

function setAim(e) {
  const p = toCanvas(e);
  aim = clampAim(Math.atan2(p.y - SHOOT_Y, p.x - SHOOT_X));
}

function fire() {
  if (shot || S.over || !S.cur) return;
  hintOn = false;
  shot = { x: SHOOT_X, y: SHOOT_Y, vx: Math.cos(aim) * SPEED, vy: Math.sin(aim) * SPEED, b: S.cur };
  S.stats.shots++;
  if (S.mode === 'puzzle') { S.q.i++; syncQueue(); }
  else {
    S.cur = S.next;
    S.next = null; // decided after the shot lands, using the new board
  }
  recoil = 1;
  sfx('shoot');
}

// Swap the whole bullet (Space, right click, or the single preview in matching mode).
function swap() {
  if (shot || S.over || !S.next) return;
  if (S.mode === 'puzzle') return swapQueue(['ops', 'nums']);
  [S.cur, S.next] = [S.next, S.cur];
  sfx('swap'); ui();
}
// Swap just the operator ('op') or just the number ('k').
function swapPart(part) {
  if (shot || S.over || !S.next) return;
  if (S.mode === 'puzzle') return swapQueue([part === 'op' ? 'ops' : 'nums']);
  if (S.cur.num || S.next.num) return swap();
  const t = S.cur[part];
  S.cur = { ...S.cur, [part]: S.next[part] };
  S.next = { ...S.next, [part]: t };
  sfx('swap'); ui();
}

// Move a point one small step; returns the hit bubble [r, c], 'ceiling' or null.
function step(p, dt, hr = HIT) {
  p.x += p.vx * dt; p.y += p.vy * dt;
  if (p.x < LEFT + BR) { p.x = 2 * (LEFT + BR) - p.x; p.vx = Math.abs(p.vx); p.bounced = true; }
  if (p.x > RIGHT - BR) { p.x = 2 * (RIGHT - BR) - p.x; p.vx = -Math.abs(p.vx); p.bounced = true; }
  let hit = null, best = Infinity;
  eachBubble((r, c) => {
    const d = Math.hypot(p.x - cellX(r, c), p.y - cellY(r));
    if (d < R + hr && d < best) { best = d; hit = [r, c]; }
  });
  if (hit) return hit;
  if (p.y < TOP + Math.min(hr, R)) return 'ceiling';
  return null;
}

function addPoints(n) { S.score += n; S.levelScore += n; }

// Nearest empty cell for a number bubble to stick to.
function snapCell(hit, px, py) {
  const cand = hit === 'ceiling'
    ? S.rows[0].cells.map((v, c) => [0, c]).filter(([r, c]) => !at(r, c))
    : neighbours(hit[0], hit[1]).filter(([r, c]) => !at(r, c));
  let best = null, bd = Infinity;
  for (const [r, c] of cand) {
    const d = Math.hypot(px - cellX(r, c), py - cellY(r));
    if (d < bd) { bd = d; best = [r, c]; }
  }
  return best;
}

// Pop the group at (r, c) if it is big enough. Returns true if it popped.
function resolve(r, c) {
  const g = group(r, c, at(r, c));
  if (g.length < CONFIG.matchSize) return false;
  S.combo++;
  const mult = Math.min(S.combo, CONFIG.maxCombo);
  g.forEach(([x, y], i) => {
    const v = at(x, y), px = cellX(x, y), py = cellY(x);
    fx.push({ kind: 'pop', x: px, y: py, v, t: -i * 0.04 });
    burst(px, py, beadCss(v), 14, 260, i * 0.04);
    S.rows[x].cells[y] = null;
  });
  const dropped = dropFloaters();
  const pts = (CONFIG.popPoints * g.length + CONFIG.dropPoints * dropped) * mult;
  addPoints(pts);
  const st = S.stats;
  Object.assign(st, { groups: st.groups + 1, popped: st.popped + g.length, dropped: st.dropped + dropped, biggest: Math.max(st.biggest, g.length), bestCombo: Math.max(st.bestCombo, S.combo) });
  if (dropped) S.eq.text += `  ·  ${dropped} dropped`;
  fx.push({ kind: 'score', text: '+' + pts, x: cellX(r, c), y: cellY(r), t: 0 });
  if (mult > 1) {
    fx.push({ kind: 'combo', text: `Combo ×${mult}`, t: 0 });
    sfx('combo', mult);
  }
  shake = Math.min(10, 2 + g.length + dropped);
  sfx('pop', g.length, S.combo);
  if (dropped) sfx('drop', dropped);
  return true;
}

// A value that got too big bursts: it becomes a fresh random bubble
// and new random bubbles fill the empty spaces around it.
function explodeFx(r, c, banner = 'Boom!') {
  const x = cellX(r, c), y = cellY(r), v = at(r, c);
  burst(x, y, beadCss(v), 30, 420); burst(x, y, '#ffffff', 12, 300);
  fx.push({ kind: 'ring', x, y, color: '#ff5a3a', t: 0 });
  if (!fx.some(f => f.kind === 'banner' && f.t < 0.1)) fx.push({ kind: 'banner', text: banner, t: 0 });
  shake = 10;
  sfx('explode');
}
// Overload (and ÷0 in arcade): the bubble bursts into new random bubbles around it.
function explode(r, c) {
  explodeFx(r, c, S.eq && S.eq.text.includes('÷ 0') ? 'Boom!' : 'Overload!');
  S.rows[r].cells[c] = randomValue();
  for (const [a, b] of neighbours(r, c)) if (!at(a, b) && a < CONFIG.maxRows - 1) S.rows[a].cells[b] = randomValue();
}

function land(hit) {
  const b = shot.b, px = shot.x, py = shot.y;
  shot = null;
  let popped = false;
  const cell = isPlacer(b) ? snapCell(hit, px, py) : hit === 'ceiling' ? null : hit;
  if (!cell) {
    S.eq = { text: 'Missed', hit: false };
    burst(px, TOP + 4, '#ffffff', 10, 160);
    sfx('miss');
  } else {
    S.stats.hits++;
    const [r, c] = cell;
    const col = b.num ? beadCss(b.num) : OP_COLOR[b.op];
    if (isPlacer(b)) {
      S.rows[r].cells[c] = { ...placeVal(b) };
      S.eq = { text: `Placed ${fmt(placeVal(b))}`, hit: true };
    }
    // An operator changes the bubble it hits and every equal bubble touching it.
    const changed = isPlacer(b) ? [[r, c]] : group(r, c, at(r, c));
    // Dividing by zero has no answer: the hit group blows up instead (see below).
    const divZero = !isPlacer(b) && b.op === '÷' && K(b.k).n === 0;
    if (divZero) S.eq = { text: `${fmtOperand(at(r, c))} ÷ 0 has no answer  ·  Boom!`, hit: true };
    else if (!isPlacer(b)) {
      const before = at(r, c), after = apply(before, b.op, b.k);
      for (const [x, y] of changed) S.rows[x].cells[y] = { ...after };
      S.eq = { text: `${fmtOperand(before)} ${b.op} ${fmtOperand(K(b.k))} = ${fmt(after)}${changed.length > 1 ? `  ·  ×${changed.length} bubbles` : ''}`, hit: true };
    }
    for (const [x, y] of changed) {
      fx.push({ kind: 'ring', x: cellX(x, y), y: cellY(x), color: col, t: 0 });
      burst(cellX(x, y), cellY(x), col, 8, 140);
    }
    sfx('hit');
    // Overload adds random bubbles, so it is off in puzzles to keep them exact.
    if (divZero) {
      if (S.mode === 'puzzle') {
        // puzzles stay exact: the group just bursts, and whatever hung from it drops
        for (const [x, y] of changed) { explodeFx(x, y); S.rows[x].cells[y] = null; }
        const dropped = dropFloaters();
        if (dropped) S.eq.text += `  ·  ${dropped} dropped`;
      } else for (const [x, y] of changed) if (at(x, y)) explode(x, y);
    } else if (S.mode !== 'puzzle' && overloaded(at(r, c))) { S.eq.text += '  ·  Overload!'; for (const [x, y] of changed) if (at(x, y)) explode(x, y); }
    else popped = resolve(r, c);
  }
  if (!popped) S.combo = 0;
  if (S.mode === 'puzzle') { puzzleAfterShot(); return; }
  if (S.levelScore >= S.goal) victory();
  else {
    if (!countBubbles()) {
      addPoints(CONFIG.clearBonus);
      fillBoard();
      S.shotsLeft = CONFIG.pushEvery;
      fx.push({ kind: 'banner', text: `Board cleared! +${CONFIG.clearBonus}`, t: 0 });
      sfx('clear');
      if (S.levelScore >= S.goal) victory();
    } else if (--S.shotsLeft <= 0) { pushRow(); S.shotsLeft = CONFIG.pushEvery; }
    checkLose();
  }
  S.next = makeNext(S.cur);
  ui();
}

function countBubbles() { let n = 0; eachBubble(() => n++); return n; }

function fall(r, c, v, vy = 0, vx = 0) {
  fx.push({ kind: 'fall', x: cellX(r, c), y: cellY(r), v, vy, vx, spin: (Math.random() - 0.5) * 6, t: 0 });
  S.rows[r].cells[c] = null;
}

function dropFloaters() {
  const seen = new Set(), stack = [];
  S.rows[0].cells.forEach((v, c) => { if (v) { seen.add('0,' + c); stack.push([0, c]); } });
  while (stack.length) {
    const [a, b] = stack.pop();
    for (const [x, y] of neighbours(a, b)) {
      const k = x + ',' + y;
      if (!seen.has(k) && at(x, y)) { seen.add(k); stack.push([x, y]); }
    }
  }
  let n = 0;
  eachBubble((r, c, v) => { if (!seen.has(r + ',' + c)) { fall(r, c, v, -60 - Math.random() * 80, (Math.random() - 0.5) * 80); n++; } });
  return n;
}

function victory() {
  let n = 0;
  eachBubble((r, c, v) => { fall(r, c, v, -150 - Math.random() * 350, (Math.random() - 0.5) * 200); n++; });
  const bonus = n * CONFIG.victoryPoints;
  S.score += bonus;
  S.stats.bonus = bonus;
  S.stats.time = Date.now() - S.stats.start;
  S.over = 'victory';
  S.overAt = clock;
  reachLevel(S.level + 1);
  S.stats.newBackdrop = openBackdropsTo(S.level + 1) ? BACKDROPS[S.level % BACKDROPS.length].name : null;
  confetti();
  sfx('victory');
}

function confetti() {
  for (let i = 0; i < 140; i++) {
    fx.push({ kind: 'confetti', x: Math.random() * W, y: -10 - Math.random() * 200, vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 120,
      rot: Math.random() * 6, spin: (Math.random() - 0.5) * 10, color: `hsl(${rnd(0, 360)} 90% 60%)`, t: 0 });
  }
}

// ---------- Puzzle mode ----------
// Handmade boards (puzzles.js) with a fixed queue of operators and numbers.
// Clear every bubble in as few shots as possible: par = 3 stars, par + 1 = 2 stars, more = 1 star.
const PZ = window.PUZZLES || { groups: [], levels: [] };
let arcadeS = null; // the arcade game, kept while a puzzle is open
const parseVal = t => t.includes('/') ? F(+t.split('/')[0], +t.split('/')[1]) : F(+t);
const levelOf = id => PZ.levels.find(l => l.id === id);
const inGroup = g => PZ.levels.filter(l => l.group === g);
const levelName = lv => `${lv.group + 1}-${inGroup(lv.group).indexOf(lv) + 1}`;
function progress() { try { return JSON.parse(localStorage.getItem('arithmajig-puzzles')) || {}; } catch (e) { return {}; } }
function saveStars(id, stars) {
  const p = progress();
  p[id] = Math.max(p[id] || 0, stars);
  try { localStorage.setItem('arithmajig-puzzles', JSON.stringify(p)); } catch (e) {}
}
function unlocked(lv) {
  const list = inGroup(lv.group), i = list.indexOf(lv);
  return i === 0 || (progress()[list[i - 1].id] || 0) > 0;
}
const starsFor = (lv, used) => used <= lv.par ? 3 : used <= lv.par + 1 ? 2 : 1;

function startPuzzle(id) {
  const lv = levelOf(id);
  if (!S || S.mode !== 'puzzle') arcadeS = S;
  S = { mode: 'puzzle', id, rows: [], score: 0, level: 1, goal: Infinity, levelScore: 0, combo: 0, shotsLeft: Infinity,
    stats: freshStats(), ops: [], eq: null, over: null,
    q: { ops: lv.queue.map(t => t[0]), nums: lv.queue.map(t => +t.slice(1)), i: 0 } };
  for (let r = 0; r < CONFIG.maxRows; r++) S.rows.push(makeRow(r % 2 === 1, false));
  lv.rows.forEach((line, r) => line.trim().split(/\s+/).forEach((t, c) => { if (t !== '.') S.rows[r].cells[c] = parseVal(t); }));
  syncQueue();
  shot = null; fx.length = 0;
  fx.push({ kind: 'banner', text: 'Puzzle ' + levelName(lv), t: 0 });
  hintOn = true;
  show('game');
}

function leavePuzzle() {
  if (!S || S.mode !== 'puzzle') return;
  S = arcadeS; arcadeS = null; shot = null; fx.length = 0;
  if (!S) newGame();
}

function syncQueue() {
  const { ops, nums, i } = S.q;
  S.cur = i < ops.length ? { op: ops[i], k: nums[i] } : null;
  S.next = i + 1 < ops.length ? { op: ops[i + 1], k: nums[i + 1] } : null;
}

// Swap the current and next entries of the operator queue, the number queue, or both.
function swapQueue(keys) {
  const i = S.q.i;
  if (i + 1 >= S.q.ops.length) return;
  for (const k of keys) { const a = S.q[k]; [a[i], a[i + 1]] = [a[i + 1], a[i]]; }
  syncQueue();
  sfx('swap');
}

function puzzleAfterShot() {
  const n = countBubbles(), lv = levelOf(S.id);
  syncQueue();
  if (!n) {
    const used = S.q.i, stars = starsFor(lv, used);
    saveStars(S.id, stars);
    S.over = 'pwin'; S.overAt = clock;
    confetti(); sfx('victory');
    setTimeout(() => showResult(true, stars, used), 1100);
  } else {
    // new bubble shots still in the queue can add the bubbles a match needs
    const placers = S.q.ops.slice(S.q.i).filter(o => o === PLACE).length;
    const short = n + placers < CONFIG.matchSize;
    if (!S.cur || short) {
      S.over = 'pfail'; S.overAt = clock;
      sfx('lose');
      setTimeout(() => showResult(false, 0, S.q.i, S.cur ? 'There are not enough bubbles left to make a match.' : 'You have used every shot.'), 700);
    }
  }
}

function showResult(won, stars, used, reason) {
  if (screen !== 'game' || !S || S.mode !== 'puzzle') return;
  const lv = levelOf(S.id), list = inGroup(lv.group), next = list[list.indexOf(lv) + 1];
  $('result-title').textContent = won ? 'Cleared!' : 'Out of moves';
  $('result-stars').hidden = !won;
  $('result-stars').innerHTML = [1, 2, 3].map(i => `<span class="${i <= stars ? 'on' : ''}">★</span>`).join('');
  $('result-stars').setAttribute('aria-label', `${stars} of 3 stars`);
  $('result-text').textContent = won
    ? `Puzzle ${levelName(lv)} cleared in ${used} shot${used === 1 ? '' : 's'}. Par is ${lv.par}.` + (stars < 3 ? ` Clear it in ${lv.par} for 3 stars.` : '')
    : reason;
  $('r-next').hidden = !(won && next);
  $('r-next').dataset.id = next ? next.id : '';
  show('result');
}

function renderLevels() {
  const p = progress();
  $('level-groups').innerHTML = PZ.groups.map((g, gi) => `
    <section class="lgroup"><h3>${g.name} <span class="opsline">${g.ops}</span></h3><div class="lgrid">
    ${inGroup(gi).map((lv, i) => {
      const open = unlocked(lv), st = p[lv.id] || 0;
      return `<button class="lvl" data-id="${lv.id}" ${open ? '' : 'disabled aria-label="Locked"'}>
        <b>${open ? i + 1 : '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h1Zm2 0h6V7a3 3 0 0 0-6 0v3Z"/></svg>'}</b>
        <span class="st">${[1, 2, 3].map(k => `<i class="${k <= st ? 'on' : ''}">★</i>`).join('')}</span></button>`;
    }).join('')}</div></section>`).join('');
}

function pushRow() {
  S.rows.pop();
  S.rows.unshift(makeRow(!S.rows[0].shift, true));
  seedClusters(0);
  fx.push({ kind: 'banner', text: 'New row!', t: 0 });
  rowSlide = 1;
  shake = 6;
  sfx('row');
}

function checkLose() {
  if (S.over) return;
  if (S.rows[CONFIG.maxRows - 1].cells.some(Boolean)) { S.over = 'lose'; S.overAt = clock; sfx('lose'); }
}

// ---------- Effects ----------
let recoil = 0, rowSlide = 0;
function burst(x, y, color, n, speed, delay = 0) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8);
    fx.push({ kind: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: 2 + Math.random() * 3, color, life: 0.45 + Math.random() * 0.35, t: -delay });
  }
}

// ---------- Sprites (drawn once, then reused) ----------
// Montessori bead-stair colours for 1-10, as [hue, saturation, lightness].
// Integers use their own number (repeating every 10), fractions use their denominator, 0 is grey.
const BEADS = {
  0: [200, 8, 55],   // zero: grey
  1: [0, 78, 50],    // red
  2: [128, 55, 40],  // green
  3: [336, 82, 80, 0.55], // pink (4th value softens the edge shading so it stays pink, not red)
  4: [56, 95, 76],   // pale lemon yellow (kept light so it stands apart from gold)
  5: [195, 80, 64],  // light blue
  6: [272, 50, 64],  // lavender
  7: [40, 20, 94],   // white
  8: [24, 50, 34],   // brown
  9: [226, 70, 34],  // dark blue
  10: [38, 88, 48],  // deep gold
};
// Fractions are split: numerator colour on the top half, denominator colour on the bottom.
const beadNum = n => { n = Math.abs(n); return n === 0 ? 0 : (n - 1) % 10 + 1; };
const beadOf = v => beadNum(v.n);
const beadBottom = v => v.d === 1 ? beadOf(v) : beadNum(v.d);
// Negative values get a dark outer ring.
const toneOf = v => v.n < 0 ? 1 : 0;
const beadCss = v => { const [h, s, l] = BEADS[beadOf(v)]; return `hsl(${h} ${s}% ${l}%)`; };
const darkBeadId = b => BEADS[b][2] < 52;

function offscreen(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * PX); c.height = Math.ceil(h * PX);
  const g = c.getContext('2d'); g.scale(PX, PX);
  return [c, g];
}

const spheres = new Map();
const SP = R + 3; // sprite half-size
function sphere(bead, tone = 0, bottom = bead) {
  const id = bead + ':' + bottom + ':' + tone;
  if (spheres.has(id)) return spheres.get(id);
  const cl = x => Math.max(4, Math.min(98, x));
  const [c, g] = offscreen(SP * 2, SP * 2), x = SP, r = R - 1;
  // soft shadow
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath(); g.arc(x + 1.5, x + 2.5, r, 0, Math.PI * 2); g.fill();
  const halves = bottom === bead ? [[bead, 0, SP * 2]] : [[bead, 0, x], [bottom, x, SP * 2 - x]];
  for (const [b, y0, hgt] of halves) {
  const [h, s, l, e = 1] = BEADS[b];
  g.save(); g.beginPath(); g.rect(0, y0, SP * 2, hgt); g.clip();
  // body
  let gr = g.createRadialGradient(x - r * 0.35, x - r * 0.4, r * 0.05, x, x, r * 1.05);
  gr.addColorStop(0, `hsl(${h} ${s}% ${cl(l + 32)}%)`);
  gr.addColorStop(0.35, `hsl(${h} ${s}% ${cl(l + 6)}%)`);
  gr.addColorStop(0.85, `hsl(${h} ${s}% ${cl(l - 14 * e)}%)`);
  gr.addColorStop(1, `hsl(${h} ${s}% ${cl(l - 26 * e)}%)`);
  g.fillStyle = gr;
  g.beginPath(); g.arc(x, x, r, 0, Math.PI * 2); g.fill();
  // bounce light from below
  gr = g.createRadialGradient(x, x + r * 0.9, 0, x, x + r * 0.9, r * 0.8);
  gr.addColorStop(0, `hsla(${h} ${s}% ${cl(l + 25)}% / 0.5)`);
  gr.addColorStop(1, `hsla(${h} ${s}% ${cl(l + 25)}% / 0)`);
  g.fillStyle = gr;
  g.beginPath(); g.arc(x, x, r, 0, Math.PI * 2); g.fill();
  // rim, plus the marker rings for negatives and fractions
  g.strokeStyle = `hsl(${h} ${s}% ${cl(l - 32 * e)}%)`; g.lineWidth = 1.5;
  g.beginPath(); g.arc(x, x, r - 0.5, 0, Math.PI * 2); g.stroke();
  g.restore();
  }
  if (bottom !== bead) { // seam between the halves
    g.fillStyle = 'rgba(20,20,30,0.55)'; g.fillRect(x - r + 1, x - 1, 2 * r - 2, 2);
  }
  if (tone === 1) {
    g.strokeStyle = 'rgba(10,12,20,0.85)'; g.lineWidth = 4;
    g.beginPath(); g.arc(x, x, r - 2.5, 0, Math.PI * 2); g.stroke();
  }
  // specular highlights
  g.save(); g.translate(x - r * 0.38, x - r * 0.48); g.rotate(-0.6);
  gr = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.38);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.scale(1, 0.55);
  g.beginPath(); g.arc(0, 0, r * 0.38, 0, Math.PI * 2); g.fill();
  g.restore();
  // soft rim light along the lower-right edge (replaces the old hard white dot)
  gr = g.createRadialGradient(x - r * 0.3, x - r * 0.3, r * 0.9, x - r * 0.3, x - r * 0.3, r * 1.42);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.save(); g.beginPath(); g.arc(x, x, r - 1.5, 0, Math.PI * 2); g.clip();
  g.fillStyle = gr; g.fillRect(0, 0, SP * 2, SP * 2);
  g.restore();
  spheres.set(id, c);
  return c;
}

// The well: deep water gradient, light rays and a faint honeycomb.
let bg, bgc, walls, wc;
// Painted well backgrounds generated with OpenArt; the gradient and rays are the fallback while one loads.
// Arcade moves to the next one each level unless the player picks one in Options;
// each puzzle has its own, going round the list.
// dim: how much to darken a bright scene so the bubbles stand out.
const BACKDROPS = [
  { id: 'well', name: 'Lagoon' }, { id: 'autumn', name: 'Autumn wood', dim: 0.3 }, { id: 'reef', name: 'Coral reef' },
  { id: 'meadow', name: 'Alpine meadow', dim: 0.42 }, { id: 'kelp', name: 'Kelp forest' }, { id: 'canyon', name: 'Canyon dusk' },
  { id: 'night', name: 'Night sea' }, { id: 'bamboo', name: 'Bamboo mist', dim: 0.45 }, { id: 'ice', name: 'Arctic' },
  { id: 'aurora', name: 'Northern lights' }, { id: 'ruins', name: 'Sunken ruins' }, { id: 'blossom', name: 'Cherry blossom', dim: 0.32 },
];
const backdropImgs = new Map();
let backdropId = null, backdropPick = 'auto', backdropsOpen = 1;
// Aiming assistance: 0 none, 1 line, 2 line + highlight (and the new-bubble ghost), 3 also previews new values.
let assist = 3;
try { const a = localStorage.getItem('arithmajig-assist'); if (a !== null && a >= 0 && a <= 3) assist = +a; } catch (e) {}
try { backdropPick = localStorage.getItem('arithmajig-bg') || 'auto'; backdropsOpen = Math.max(1, +localStorage.getItem('arithmajig-bg-open') || 1); } catch (e) {}
// The first background is open from the start; beating arcade level n opens the one for level n + 1.
const backdropOpen = id => BACKDROPS.findIndex(b => b.id === id) < backdropsOpen;
// Arcade checkpoints: a new game can start at any of these once that level has been reached.
const CHECKPOINTS = [1, 5, 10, 15, 20, 25, 30];
let reached = 1, startPick = 1;
try { reached = Math.max(+localStorage.getItem('arithmajig-reached') || 1, backdropsOpen); } catch (e) {}
function reachLevel(n) {
  if (n <= reached) return;
  reached = n;
  try { localStorage.setItem('arithmajig-reached', n); } catch (e) {}
}
function renderStarts() {
  const open = CHECKPOINTS.filter(c => c <= reached);
  if (!open.includes(startPick)) startPick = 1;
  $('starts').hidden = open.length < 2;
  $('start-seg').innerHTML = open.map(c => `<button data-start="${c}" aria-pressed="${c === startPick}">${c}</button>`).join('');
}
function openBackdropsTo(n) {
  n = Math.min(BACKDROPS.length, n);
  if (n <= backdropsOpen) return false;
  backdropsOpen = n;
  try { localStorage.setItem('arithmajig-bg-open', n); } catch (e) {}
  return true;
}
function backdropImg(id) {
  if (!backdropImgs.has(id)) {
    const img = new Image();
    img.onload = () => { if (bgc && backdropId === id) buildBg(img); };
    img.src = `assets/${id}.jpg`;
    backdropImgs.set(id, img);
  }
  return backdropImgs.get(id);
}
const readyImg = img => img && img.complete && img.naturalWidth ? img : null;
function wantedBackdrop() {
  if (!S) return BACKDROPS[0].id;
  if (S.mode === 'puzzle') return BACKDROPS[Math.max(0, PZ.levels.findIndex(l => l.id === S.id)) % BACKDROPS.length].id;
  if (backdropPick !== 'auto' && backdropOpen(backdropPick)) return backdropPick;
  return BACKDROPS[((S.level || 1) - 1) % BACKDROPS.length].id;
}
// Called every frame; only redraws when the wanted background changes.
function syncBackdrop() {
  const id = wantedBackdrop();
  if (id === backdropId) return;
  backdropId = id;
  if (bgc) buildBg(readyImg(backdropImg(id)));
}
function buildBg(img) {
  let gr = bgc.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#0f4b4c'); gr.addColorStop(0.7, '#0a2f33'); gr.addColorStop(1, '#061c20');
  bgc.fillStyle = gr; bgc.fillRect(0, 0, W, H);
  if (img) {
    const s = Math.max(BW / img.width, (H - TOP) / img.height), w = img.width * s, h = img.height * s;
    bgc.save(); bgc.beginPath(); bgc.rect(0, HUD, W, H - HUD); bgc.clip();
    bgc.drawImage(img, LEFT + (BW - w) / 2, H - h, w, h);
    const bd = BACKDROPS.find(b => b.id === backdropId);
    if (bd && bd.dim) { bgc.fillStyle = `rgba(8,20,28,${bd.dim})`; bgc.fillRect(0, HUD, W, H - HUD); }
    bgc.restore();
  }
  bgc.globalCompositeOperation = 'lighter';
  for (let i = 0; i < (img ? 0 : 6); i++) {
    const x = LEFT + (i + 0.5) * BW / 6 + (Math.random() - 0.5) * 30, w = 18 + Math.random() * 30;
    gr = bgc.createLinearGradient(0, 0, 0, H * 0.8);
    gr.addColorStop(0, 'rgba(120,255,230,0.07)'); gr.addColorStop(1, 'rgba(120,255,230,0)');
    bgc.fillStyle = gr;
    bgc.beginPath(); bgc.moveTo(x - w / 2, 0); bgc.lineTo(x + w / 2, 0); bgc.lineTo(x + w * 1.8 - 40, H * 0.8); bgc.lineTo(x - w * 1.2 - 40, H * 0.8); bgc.fill();
  }
  bgc.globalCompositeOperation = 'source-over';
  bgc.strokeStyle = 'rgba(160,255,235,0.05)'; bgc.lineWidth = 1;
  for (let r = 0; r < CONFIG.maxRows; r++) for (let c = 0; c < CONFIG.cols; c++) {
    const x = LEFT + R + c * 2 * R + (r % 2 ? R : 0), y = cellY(r);
    bgc.beginPath();
    for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; bgc[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * R * 1.1, y + Math.sin(a) * R * 1.1); }
    bgc.closePath(); bgc.stroke();
  }
  // shooter pad
  gr = bgc.createRadialGradient(SHOOT_X, SHOOT_Y + 30, 0, SHOOT_X, SHOOT_Y + 30, 120);
  gr.addColorStop(0, 'rgba(95,211,196,0.18)'); gr.addColorStop(1, 'rgba(95,211,196,0)');
  bgc.fillStyle = gr; bgc.fillRect(0, DANGER_Y, W, H - DANGER_Y);
}

// Walls and ceiling: bevelled stone-teal pillars with rivets.
function buildWalls() {
  const side = (x0, w, flip) => {
    const gr = wc.createLinearGradient(x0, 0, x0 + w, 0);
    const a = '#1f6f68', b = '#0b3836';
    gr.addColorStop(0, flip ? a : b); gr.addColorStop(0.5, '#2a8c82'); gr.addColorStop(1, flip ? b : a);
    wc.fillStyle = gr; wc.fillRect(x0, HUD, w, H - HUD);
  };
  side(0, LEFT, false); side(RIGHT, W - RIGHT, true);
  let gr = wc.createLinearGradient(0, 0, 0, HUD);
  gr.addColorStop(0, '#0a2f2e'); gr.addColorStop(1, '#06201f');
  wc.fillStyle = gr; wc.fillRect(0, 0, W, HUD);
  gr = wc.createLinearGradient(0, HUD, 0, TOP);
  gr.addColorStop(0, '#0b3836'); gr.addColorStop(0.5, '#2a8c82'); gr.addColorStop(1, '#1f6f68');
  wc.fillStyle = gr; wc.fillRect(0, HUD, W, TOP - HUD);
  wc.fillStyle = '#7ff0dc';
  wc.fillRect(LEFT - 2, TOP - 2, 2, H); wc.fillRect(RIGHT, TOP - 2, 2, H); wc.fillRect(LEFT - 2, TOP - 2, BW + 4, 2);
  for (let y = TOP + 30; y < H; y += 56) for (const x of [LEFT / 2, RIGHT + (W - RIGHT) / 2]) {
    wc.fillStyle = '#0a2b2a'; wc.beginPath(); wc.arc(x, y + 1, 3, 0, Math.PI * 2); wc.fill();
    wc.fillStyle = '#8fe8d8'; wc.beginPath(); wc.arc(x, y, 2.4, 0, Math.PI * 2); wc.fill();
  }
}

// Rebuild the pre-drawn layers at the current resolution.
function buildStatic() {
  spheres.clear();
  [bg, bgc] = offscreen(W, H);
  buildBg(backdropId ? readyImg(backdropImg(backdropId)) : null);
  [walls, wc] = offscreen(W, H);
  buildWalls();
}

// ---------- Drawing ----------
function rr(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function text(t, x, y, size, fill, stroke, weight = 800, width = 3) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = width; ctx.strokeStyle = stroke; ctx.strokeText(t, x, y); }
  ctx.fillStyle = fill; ctx.fillText(t, x, y);
}

// A shot number: whole numbers as text; fractions stacked (numerator over denominator),
// with a minus sign in front when negative. measure returns the width without drawing.
function operandWidth(k, size) {
  const q = K(k);
  ctx.font = `800 ${size}px ${FONT}`;
  if (q.d === 1) return ctx.measureText(fmt(q)).width;
  const fs = size * 0.62;
  ctx.font = `800 ${fs}px ${FONT}`;
  const w = Math.max(ctx.measureText(String(Math.abs(q.n))).width, ctx.measureText(String(q.d)).width);
  return w + (q.n < 0 ? ctx.measureText('−').width : 0);
}
function drawOperand(k, x, y, size) {
  const q = K(k);
  if (q.d === 1) { text(fmt(q), x, y, size, '#fff', 'rgba(0,0,0,0.45)', 800, 3); return; }
  const fs = size * 0.62, w = operandWidth(k, size);
  ctx.font = `800 ${fs}px ${FONT}`;
  const sign = q.n < 0 ? ctx.measureText('−').width : 0, cx = x - w / 2 + sign + (w - sign) / 2;
  if (sign) text('−', x - w / 2 + sign / 2, y, fs, '#fff', 'rgba(0,0,0,0.45)', 800, 3);
  text(String(Math.abs(q.n)), cx, y - fs * 0.5, fs, '#fff', 'rgba(0,0,0,0.45)', 800, 3);
  text(String(q.d), cx, y + fs * 0.62, fs, '#fff', 'rgba(0,0,0,0.45)', 800, 3);
  const bw = (w - sign) * 0.6 + 2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(cx - bw, y + fs * 0.06); ctx.lineTo(cx + bw, y + fs * 0.06); ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(cx - bw, y + fs * 0.06); ctx.lineTo(cx + bw, y + fs * 0.06); ctx.stroke();
  ctx.lineCap = 'butt';
}

const inkFor = bead => darkBeadId(bead) ? ['#ffffff', 'rgba(0,0,0,0.55)'] : ['#0d1f1e', 'rgba(255,255,255,0.75)'];

function drawValue(v, x, y, size) {
  if (v.d === 1) {
    const [ink, halo] = inkFor(beadOf(v));
    const t = fmt(v);
    const fs = t.length <= 2 ? size : t.length === 3 ? size * 0.8 : size * 2.2 / t.length;
    text(t, x, y + fs * 0.06, fs, ink, halo);
  } else {
    const top = (v.n < 0 ? '−' : '') + Math.abs(v.n), bot = String(v.d);
    const fs = size * (Math.max(top.length, bot.length) <= 2 ? 0.62 : 0.5);
    const [i1, h1] = inkFor(beadOf(v)), [i2, h2] = inkFor(beadBottom(v));
    text(top, x, y - fs * 0.52, fs, i1, h1, 800, 2.5);
    text(bot, x, y + fs * 0.62, fs, i2, h2, 800, 2.5);
  }
}

function drawBubble(x, y, v, scale = 1, alpha = 1, rot = 0) {
  ctx.globalAlpha = alpha;
  const s = SP * scale;
  if (rot) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(sphere(beadOf(v), toneOf(v), beadBottom(v)), -s, -s, s * 2, s * 2); ctx.restore(); }
  else ctx.drawImage(sphere(beadOf(v), toneOf(v), beadBottom(v)), x - s, y - s, s * 2, s * 2);
  if (scale > 0.5 && scale < 1.3) drawValue(v, x, y, R * scale * 0.95);
  ctx.globalAlpha = 1;
}

function drawBullet(b, x, y, scale = 1) {
  if (b.num) { drawBubble(x, y, b.num, scale * 0.85); return; }
  const r = BR * scale * 1.45, col = OP_COLOR[b.op];
  const glow = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 1.9);
  glow.addColorStop(0, col + 'aa'); glow.addColorStop(1, col + '00');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, Math.PI * 2); ctx.fill();
  const gr = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, col); gr.addColorStop(1, '#00000066');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col; ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = '#ffffffdd'; ctx.lineWidth = 2; ctx.stroke();
  // shrink the number to fit, e.g. −4 or a stacked fraction
  let fs = r * 1.08;
  const symW = () => fs * (b.op === PLACE ? 0.74 : 0.5);
  while (fs > r * 0.6 && symW() + fs * 0.08 + operandWidth(b.k, fs) > r * 1.75) fs *= 0.92;
  const tw = operandWidth(b.k, fs), sw = symW(), gap = fs * 0.08, x0 = x - (sw + gap + tw) / 2;
  drawOp(b.op, x0 + sw / 2, y, sw);
  drawOperand(b.k, x0 + sw + gap + tw / 2, y + r * 0.08, fs);
}

// Next-operator and next-number previews beside the shooter.
function drawOpChip(op, x, y, r = 17) {
  const col = OP_COLOR[op];
  const gr = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, col); gr.addColorStop(1, '#00000066');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col; ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = '#ffffffdd'; ctx.lineWidth = 2; ctx.stroke();
  drawOp(op, x, y, r * (op === PLACE ? 1.05 : 0.76));
}
function drawNumChip(k, x, y, r = 17) {
  const gr = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  gr.addColorStop(0, '#9ff5e6'); gr.addColorStop(0.4, '#2a8c82'); gr.addColorStop(1, '#0b3836');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffffdd'; ctx.lineWidth = 2; ctx.stroke();
  let fs = r * 1.18;
  while (fs > r * 0.6 && operandWidth(k, fs) > r * 1.6) fs *= 0.92;
  drawOperand(k, x, y + r * 0.09, fs);
}

// Operator symbols drawn as shapes rather than font glyphs, so ÷ (bar with two
// well-spaced round dots) can't be mistaken for + on small screens.
function drawOp(op, x, y, w) {
  const h = w / 2, lw = w * (op === PLACE ? 0.1 : 0.17);
  const shape = () => {
    ctx.beginPath();
    if (op === '+') { ctx.moveTo(x - h, y); ctx.lineTo(x + h, y); ctx.moveTo(x, y - h); ctx.lineTo(x, y + h); }
    if (op === '−') { ctx.moveTo(x - h, y); ctx.lineTo(x + h, y); }
    if (op === '×') { const d = h * 0.78; ctx.moveTo(x - d, y - d); ctx.lineTo(x + d, y + d); ctx.moveTo(x + d, y - d); ctx.lineTo(x - d, y + d); }
    if (op === '÷') { ctx.moveTo(x - h * 0.9, y); ctx.lineTo(x + h * 0.9, y); }
    if (op === PLACE) {
      // three tangent hollow circles, two on top and one below (a triangle pointing down)
      const cr = w * 0.25, dy = cr * Math.sqrt(3) / 2;
      for (const [cx, cy] of [[x - cr, y - dy * 0.75], [x + cr, y - dy * 0.75], [x, y + dy * 1.25]]) { const rr = cr - lw / 2; ctx.moveTo(cx + rr, cy); ctx.arc(cx, cy, rr, 0, Math.PI * 2); }
    }
    ctx.stroke();
    if (op === '÷') for (const dy of [-h * 0.95, h * 0.95]) { ctx.beginPath(); ctx.arc(x, y + dy, w * 0.16, 0, Math.PI * 2); ctx.fill(); }
  };
  ctx.lineCap = 'round';
  const outline = lw + (op === PLACE ? 2 : 3);
  ctx.strokeStyle = ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = outline;
  ctx.save(); ctx.lineWidth = outline; shape(); ctx.restore();
  // dots get the same dark outline via a slightly larger fill
  if (op === '÷') for (const dy of [-h * 0.95, h * 0.95]) { ctx.beginPath(); ctx.arc(x, y + dy, w * 0.16 + 1.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = ctx.fillStyle = '#fff'; ctx.lineWidth = lw;
  shape();
  ctx.lineCap = 'butt';
}

// Dotted trajectory; returns the bubble it would hit.
function drawGuide() {
  const p = { x: SHOOT_X, y: SHOOT_Y, vx: Math.cos(aim), vy: Math.sin(aim) };
  const col = S.cur && !S.cur.num ? OP_COLOR[S.cur.op] : '#fff';
  let hit = null;
  for (let i = 0; i < 300 && !hit; i++) {
    for (let s = 0; s < 4 && !hit; s++) hit = step(p, 1.5, hitRadius(S.cur));
    if (hit || i < 8 || i % 3) continue;
    const phase = ((i / 3 - clock * 6) % 4 + 4) % 4;
    ctx.globalAlpha = 0.35 + 0.5 * (phase < 1 ? 1 - phase : 0) ;
    ctx.fillStyle = i % 6 ? '#ffffff' : col;
    ctx.beginPath(); ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (!hit) return null;
  if (isPlacer(S.cur)) { const cell = snapCell(hit, p.x, p.y); return cell && { ghost: cell }; }
  return hit !== 'ceiling' ? { cell: hit } : null;
}

function drawTarget([r, c]) {
  const x = cellX(r, c), y = cellY(r), pulse = 0.5 + 0.5 * Math.sin(clock * 8);
  const col = S.cur && !S.cur.num ? OP_COLOR[S.cur.op] : '#fff';
  ctx.save();
  ctx.shadowColor = col; ctx.shadowBlur = 16;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 + pulse * 1.5;
  ctx.beginPath(); ctx.arc(x, y, R + 2 + pulse * 2, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  // corner brackets
  ctx.strokeStyle = col; ctx.lineWidth = 3;
  const d = R + 7 + pulse * 2;
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2 + clock;
    ctx.beginPath(); ctx.arc(x, y, d, a - 0.25, a + 0.25); ctx.stroke();
  }
}

// High assist: show what the hit bubble will become (or that ÷0 blows it up).
function drawPreview([r, c]) {
  const x = cellX(r, c), y = cellY(r), v = at(r, c), b = S.cur;
  if (!v || !b || isPlacer(b)) return;
  const after = b.op === '÷' && K(b.k).n === 0 ? null : apply(v, b.op, b.k);
  // ÷0 always blows up; an overload does too, but only in arcade
  if (!after || (S.mode !== 'puzzle' && overloaded(after))) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(x, y, R * 0.92, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.font = `800 ${Math.round(R * 0.6)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('BOOM', x, y + 1);
    ctx.restore();
    return;
  }
  drawBubble(x, y, after, 1, 0.8 + 0.12 * Math.sin(clock * 8));
}

function drawHint() {
  const want = hintOn && !S.over && !paused() ? 1 : 0;
  const now = performance.now() / 1000, step = Math.min(0.1, Math.max(0, now - hintClock)) * 4; hintClock = now;
  hintA = want > hintA ? Math.min(want, hintA + step) : Math.max(want, hintA - step);
  if (hintA < 0.01) return;
  const pulse = 0.5 + 0.5 * Math.sin(clock * 3);
  ctx.save();
  ctx.globalAlpha = hintA;
  // the area where a drag aims: the well above the red line
  const x = LEFT + 5, y = TOP + 5, w = BW - 10, h = DANGER_Y - TOP - 10, rr = 14;
  ctx.shadowColor = '#7ff5e4'; ctx.shadowBlur = 12 + pulse * 14;
  ctx.strokeStyle = `rgba(127,245,228,${0.45 + pulse * 0.4})`; ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]); ctx.lineDashOffset = -clock * 18;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, rr); ctx.stroke();
  ctx.setLineDash([]); ctx.shadowBlur = 0;
  const ty = H * 0.55 - 78; // just above the level banner
  text(coarse || pointerType === 'touch' ? 'Touch and drag to aim' : 'Click and drag to aim', W / 2, ty, 26, '#fff', 'rgba(0,0,0,0.6)', 800, 5);
  text('Let go to fire', W / 2, ty + 32, 19, '#bfeee6', 'rgba(0,0,0,0.6)', 700, 4);
  ctx.restore();
}

function drawCancelTip() {
  if (!aiming || shot || S.over || paused()) return;
  const held = (performance.now() - aimStart) / 1000;
  if (!below && (cancelLearned || held < 1)) return;
  ctx.save();
  ctx.globalAlpha = below ? 1 : Math.min(1, (held - 1) * 4);
  text(below ? 'Let go to cancel' : 'Drag below the red line to cancel', W / 2, DANGER_Y + 30, 20, below ? '#ffb3b3' : '#fff', 'rgba(0,0,0,0.65)', 800, 5);
  ctx.restore();
}

function drawShooter() {
  const back = recoil * 6;
  ctx.save(); ctx.translate(SHOOT_X, SHOOT_Y); ctx.rotate(aim);
  const gr = ctx.createLinearGradient(0, -11, 0, 11);
  gr.addColorStop(0, '#9ff5e6'); gr.addColorStop(0.5, '#2a8c82'); gr.addColorStop(1, '#0b3836');
  ctx.fillStyle = gr; rr(6 - back, -11, 44, 22, 6); ctx.fill();
  ctx.strokeStyle = '#06201f'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#7ff0dc'; ctx.fillRect(40 - back, -11, 4, 22);
  ctx.restore();
  // base
  const bgr = ctx.createRadialGradient(SHOOT_X - 8, SHOOT_Y - 10, 4, SHOOT_X, SHOOT_Y, 30);
  bgr.addColorStop(0, '#4fc7b8'); bgr.addColorStop(1, '#0b3836');
  ctx.fillStyle = bgr; ctx.beginPath(); ctx.arc(SHOOT_X, SHOOT_Y, 26, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7ff0dc'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#0b3836'; rr(SHOOT_X - 40, SHOOT_Y + 18, 80, 16, 8); ctx.fill();
}

function drawHud() {
  if (S.mode === 'puzzle') return drawPuzzleHud();
  // score
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fc2bd'; ctx.font = `600 12px ${FONT}`; ctx.textBaseline = 'middle';
  ctx.fillText('Score', 14, 14);
  ctx.fillStyle = '#fff'; ctx.font = `800 22px ${FONT}`;
  ctx.fillText(String(S.score), 14, 33);
  // level goal
  const x = 122, w = W - 48 - 14 - x, y = 26, h = 14; // runs up to the gear button
  const f = Math.min(1, S.levelScore / S.goal);
  ctx.fillStyle = '#9fc2bd'; ctx.font = `600 12px ${FONT}`;
  ctx.fillText(`Level ${S.level}`, x, 14);
  ctx.textAlign = 'right'; ctx.fillText(`${Math.min(S.levelScore, S.goal)} / ${S.goal}`, x + w, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; rr(x - 2, y - 2, w + 4, h + 4, 9); ctx.fill();
  if (f > 0) {
    const gr = ctx.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, '#fff2a8'); gr.addColorStop(0.5, '#ffc928'); gr.addColorStop(1, '#e08a00');
    ctx.save(); rr(x, y, Math.max(h, w * f), h, 7); ctx.clip();
    ctx.fillStyle = gr; ctx.fillRect(x, y, w * f, h);
    const sx = x + ((clock * 90) % (w + 40)) - 20; // shimmer
    const sg = ctx.createLinearGradient(sx - 20, 0, sx + 20, 0);
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.6)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg; ctx.fillRect(x, y, w * f, h);
    ctx.restore();
  }
  ctx.strokeStyle = '#ffd84a88'; ctx.lineWidth = 1.5; rr(x, y, w, h, 7); ctx.stroke();
}

function drawPuzzleHud() {
  const lv = levelOf(S.id), used = S.q.i, total = S.q.ops.length;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#9fc2bd'; ctx.font = `600 12px ${FONT}`;
  ctx.fillText('Puzzle', 14, 14);
  ctx.fillStyle = '#fff'; ctx.font = `800 22px ${FONT}`;
  ctx.fillText(levelName(lv), 14, 33);
  ctx.fillStyle = '#9fc2bd'; ctx.font = `600 12px ${FONT}`;
  ctx.fillText('Shots', 110, 14);
  ctx.fillStyle = '#fff'; ctx.font = `800 22px ${FONT}`;
  ctx.fillText(`${used} / ${total}`, 110, 33);
  ctx.fillStyle = '#9fc2bd'; ctx.font = `600 12px ${FONT}`;
  ctx.fillText(`Par ${lv.par}`, 200, 14);
  // stars still possible at this point
  const can = shot || S.over === 'pwin' ? starsFor(lv, used) : starsFor(lv, used + 1);
  for (let i = 0; i < 3; i++) drawStar(208 + i * 26, 33, 10, i < can);
}

function drawStar(x, y, r, on) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + k * Math.PI / 5, rr2 = k % 2 ? r * 0.45 : r;
    ctx[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
  }
  ctx.closePath();
  ctx.fillStyle = on ? '#ffd84a' : 'rgba(255,255,255,0.15)'; ctx.fill();
  if (on) { ctx.strokeStyle = '#a86a00'; ctx.lineWidth = 1.2; ctx.stroke(); }
}

function drawCombo() {
  if (S.combo < 1 || S.over || S.mode === 'puzzle') return;
  const next = Math.min(S.combo + 1, CONFIG.maxCombo);
  const x = RIGHT - 52, y = SHOOT_Y + 10;
  text(`×${next}`, x, y, 24, '#ffd84a', 'rgba(0,0,0,0.5)', 800, 4);
  text('next pop', x, y + 20, 12, '#ffffffbb', null, 600);
}

function overlay(lines, title) {
  const ph = 130 + lines.length * 26, pw = BW - 30, px = (W - pw) / 2, py = (H - ph) / 2;
  const appear = Math.min(1, (clock - S.overAt) * 4), sc = 0.85 + 0.15 * appear;
  ctx.save();
  ctx.globalAlpha = appear;
  ctx.translate(W / 2, H / 2); ctx.scale(sc, sc); ctx.translate(-W / 2, -H / 2);
  const gr = ctx.createLinearGradient(0, py, 0, py + ph);
  gr.addColorStop(0, '#124f4dee'); gr.addColorStop(1, '#06201fee');
  ctx.fillStyle = gr; rr(px, py, pw, ph, 20); ctx.fill();
  ctx.strokeStyle = title.color; ctx.lineWidth = 3; ctx.stroke();
  ctx.shadowColor = title.color; ctx.shadowBlur = 24;
  text(title.text, W / 2, py + 48, 58, title.color, '#3a1d00', 800, 6);
  ctx.shadowBlur = 0;
  lines.forEach((l, i) => text(l, W / 2, py + 96 + i * 26, 18, '#e6f5f2', null, 600));
  if (clock - S.overAt > 0.8) {
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(clock * 5);
    text(S.over === 'victory' ? 'Click to continue' : 'Click for a new game', W / 2, py + ph - 26, 21, '#ffd84a', null, 800);
  }
  ctx.restore();
}

function draw(dt) {
  ctx.setTransform(PX, 0, 0, PX, 0, 0);
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  ctx.drawImage(bg, 0, 0, W, H);

  // danger zone: glows harder when bubbles get close
  let low = 0;
  eachBubble(r => { low = Math.max(low, r); });
  const danger = Math.max(0, (low - (CONFIG.maxRows - 5)) / 4);
  const pulse = danger ? 0.5 + 0.5 * Math.sin(clock * (4 + danger * 8)) : 0;
  const dz = ctx.createLinearGradient(0, DANGER_Y - 40, 0, DANGER_Y + 6);
  dz.addColorStop(0, 'rgba(255,60,60,0)'); dz.addColorStop(1, `rgba(255,60,60,${0.08 + danger * pulse * 0.35})`);
  ctx.fillStyle = dz; ctx.fillRect(LEFT, DANGER_Y - 40, BW, 46);
  ctx.strokeStyle = `rgba(255,80,80,${0.6 + danger * pulse * 0.4})`; ctx.setLineDash([10, 7]); ctx.lineWidth = 2;
  ctx.lineDashOffset = -clock * 20;
  ctx.beginPath(); ctx.moveTo(LEFT, DANGER_Y); ctx.lineTo(RIGHT, DANGER_Y); ctx.stroke();
  ctx.setLineDash([]);

  drawHint();
  drawCancelTip();
  // Nothing shows until the first mouse, touch or key input, so a touch screen never starts with a guide.
  // On touch screens the aiming guide only shows while a finger is down.
  // Below the red line the shot is cancelled, so no guide there either.
  const showGuide = assist > 0 && !S.over && !shot && !paused() && !below && pointerType && (pointerType !== 'touch' || aiming);
  const target = showGuide ? drawGuide() : null;
  const highlight = target && assist >= 2;
  const slide = rowSlide * ROWH;
  if (slide) { ctx.save(); ctx.translate(0, -slide); }
  eachBubble((r, c, v) => drawBubble(cellX(r, c), cellY(r), v));
  if (slide) ctx.restore();
  if (highlight && target.cell) {
    const cells = group(target.cell[0], target.cell[1], at(...target.cell));
    for (const cell of cells) drawTarget(cell);
    if (assist >= 3) for (const cell of cells) drawPreview(cell);
  }
  if (highlight && target.ghost) {
    const [r, c] = target.ghost;
    drawBubble(cellX(r, c), cellY(r), placeVal(S.cur), 1, 0.35 + 0.15 * Math.sin(clock * 8));
  }

  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.t += dt;
    if (f.t < 0) continue;
    if (f.kind === 'pop') {
      drawBubble(f.x, f.y, f.v, 1 + f.t * 2, Math.max(0, 1 - f.t * 5));
      if (f.t > 0.2) fx.splice(i, 1);
    } else if (f.kind === 'spark') {
      f.vy += 300 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.97;
      const a = 1 - f.t / f.life;
      ctx.globalAlpha = Math.max(0, a); ctx.fillStyle = f.color;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.size * (0.5 + a * 0.5), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      if (f.t > f.life) fx.splice(i, 1);
    } else if (f.kind === 'fall') {
      f.vy += 1500 * dt; f.y += f.vy * dt; f.x += f.vx * dt;
      drawBubble(f.x, f.y, f.v, 1, Math.max(0.3, 1 - f.t * 0.5), f.t * f.spin);
      if (f.y > H + R) fx.splice(i, 1);
    } else if (f.kind === 'ring') {
      ctx.strokeStyle = f.color; ctx.globalAlpha = Math.max(0, 1 - f.t * 3); ctx.lineWidth = 4 * (1 - f.t * 2);
      ctx.beginPath(); ctx.arc(f.x, f.y, R + f.t * 60, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
      if (f.t > 0.33) fx.splice(i, 1);
    } else if (f.kind === 'trail') {
      ctx.globalAlpha = Math.max(0, 0.5 - f.t * 2); ctx.fillStyle = f.color;
      ctx.beginPath(); ctx.arc(f.x, f.y, BR * (1 - f.t * 3), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      if (f.t > 0.25) fx.splice(i, 1);
    } else if (f.kind === 'score') {
      ctx.globalAlpha = Math.max(0, 1 - f.t);
      text(f.text, f.x, f.y - f.t * 60, 26 + Math.min(1, f.t * 8) * 4, '#ffd84a', '#5a3300', 800, 4);
      ctx.globalAlpha = 1;
      if (f.t > 1) fx.splice(i, 1);
    } else if (f.kind === 'combo') {
      const s = f.t < 0.15 ? f.t / 0.15 * 1.3 : 1.3 - Math.min(0.3, (f.t - 0.15) * 2);
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, f.t - 0.8) * 2);
      ctx.save(); ctx.translate(W / 2, H * 0.45); ctx.scale(s, s); ctx.rotate(-0.06);
      text(f.text, 0, 0, 46, '#ffd84a', '#5a3300', 800, 6);
      ctx.restore(); ctx.globalAlpha = 1;
      if (f.t > 1.3) fx.splice(i, 1);
    } else if (f.kind === 'banner') {
      ctx.globalAlpha = Math.max(0, 1 - f.t / 1.4);
      text(f.text, W / 2, H * 0.55, 34, '#fff', 'rgba(0,0,0,0.5)', 800, 5);
      ctx.globalAlpha = 1;
      if (f.t > 1.4) fx.splice(i, 1);
    } else if (f.kind === 'confetti') {
      f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.spin * dt;
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.scale(1, Math.cos(f.rot * 2));
      ctx.fillStyle = f.color; ctx.fillRect(-4, -2.5, 8, 5); ctx.restore();
      if (f.y > H + 10) fx.splice(i, 1);
    }
  }

  if (!S.over || S.mode === 'puzzle') {
    drawShooter();
    if (S.cur && !shot) drawBullet(S.cur, SHOOT_X, SHOOT_Y);
    if (S.next) {
      if (S.next.num) {
        drawBullet(S.next, NEXT_X, NEXT_Y, 0.85);
        text('tap to swap', NEXT_X, NEXT_Y - 24, 12, '#ffffffaa', null, 600);
      } else {
        if (S.mode === 'puzzle') {
          // the three after next, smaller and fainter, further out on each side
          const { ops, nums, i } = S.q;
          for (let j = 2; j <= 4 && i + j < ops.length; j++) {
            ctx.globalAlpha = 1 - (j - 1) * 0.2;
            drawOpChip(ops[i + j], NEXT_OP_X - 8 - (j - 1) * 30, NEXT_Y, 11);
            drawNumChip(nums[i + j], NEXT_X + 8 + (j - 1) * 30, NEXT_Y, 11);
          }
          ctx.globalAlpha = 1;
        }
        drawOpChip(S.next.op, NEXT_OP_X, NEXT_Y);
        drawNumChip(S.next.k, NEXT_X, NEXT_Y);
        text('swap', NEXT_OP_X, NEXT_Y - 27, 12, '#ffffffaa', null, 600);
        text('swap', NEXT_X, NEXT_Y - 27, 12, '#ffffffaa', null, 600);
      }
    }
  }
  if (shot) drawBullet(shot.b, shot.x, shot.y);
  drawCombo();
  if (aiming && below && !S.over) text('Release to cancel', SHOOT_X, SHOOT_Y - 52, 16, '#fff', 'rgba(0,0,0,0.5)', 700, 4);
  ctx.drawImage(walls, 0, 0, W, H);
  ctx.restore();
  drawHud();

  if (S.over === 'victory') {
    const s = S.stats, acc = s.shots ? Math.round(100 * s.hits / s.shots) : 0;
    const secs = Math.round(s.time / 1000);
    overlay([
      `Level ${S.level} complete in ${s.shots} shots (${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')})`,
      `${s.groups} groups popped · biggest group ${s.biggest}`,
      `Best combo ×${Math.min(s.bestCombo, CONFIG.maxCombo)} · ${acc}% hit`,
      `${s.popped} popped · ${s.dropped} dropped`,
      `Leftover bubble bonus +${s.bonus}`,
      `Total score ${S.score}`,
      ...(s.newBackdrop ? [`New background unlocked: ${s.newBackdrop}`] : []),
    ], { text: 'Victory!', color: '#ffd84a' });
  } else if (S.over === 'lose') {
    overlay([`Reached level ${S.level}`, `Total score ${S.score}`], { text: 'Game over', color: '#ff6b4a' });
  }
}

// Called after every change of state: keep the game so it can be continued later.
function ui() {
  if (S.mode === 'puzzle') return;
  try { localStorage.setItem('arithmajig-save', JSON.stringify(S)); } catch (e) {}
}

// ---------- Loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  clock += dt;
  syncBackdrop();
  shake = Math.max(0, shake - dt * 30);
  recoil = Math.max(0, recoil - dt * 6);
  rowSlide = Math.max(0, rowSlide - dt * 4);
  if (shot && !paused()) {
    const n = Math.ceil(SPEED * dt / 4);
    for (let i = 0; i < n && shot; i++) {
      const hit = step(shot, dt / n, hitRadius(shot.b));
      if (shot.bounced) { shot.bounced = false; sfx('bounce'); burst(shot.x < W / 2 ? LEFT : RIGHT, shot.y, '#7ff0dc', 5, 120); }
      if (hit) land(hit);
    }
    if (shot) fx.push({ kind: 'trail', x: shot.x, y: shot.y, color: shot.b.num ? beadCss(shot.b.num) : OP_COLOR[shot.b.op], t: 0 });
  }
  draw(dt);
  requestAnimationFrame(frame);
}

// ---------- Input ----------
// Aiming follows the pointer anywhere on the page; a press must start on the play area.
// Dragging below the red line cancels the shot: releasing there does not fire.
const wrap = $('wrap');
const aimHist = [];
function track(e) {
  pointerType = e.pointerType || 'mouse';
  below = toCanvas(e).y > DANGER_Y;
  if (!below && !S.over) setAim(e);
  aimHist.push({ t: performance.now(), aim, below });
  if (aimHist.length > 30) aimHist.shift();
}
// A finger often slides a little as it lifts. On touch, fire with the aim from about
// 80 ms earlier, so the release wobble doesn't change the shot.
function steadyAim() {
  const cutoff = performance.now() - 80;
  for (let k = aimHist.length - 1; k >= 0; k--) if (aimHist[k].t <= cutoff) {
    if (!aimHist[k].below) { aim = aimHist[k].aim; below = false; }
    return;
  }
}
addEventListener('pointermove', e => { if (!paused()) track(e); });
cv.addEventListener('pointerdown', e => {
  sfx('init');
  if (paused() || e.button === 2) return;
  const q = toCanvas(e);
  if (S.over) {
    if (S.mode === 'puzzle' || clock - S.overAt < 0.8) return;
    if (S.over === 'victory') startLevel(S.level + 1); else newGame(S.start || 1);
    return;
  }
  if (Math.hypot(q.x - NEXT_X, q.y - NEXT_Y) < 30) { pointerType = e.pointerType || 'mouse'; swapPart('k'); return; }
  if (Math.hypot(q.x - NEXT_OP_X, q.y - NEXT_Y) < 30 && S.next && !S.next.num) { pointerType = e.pointerType || 'mouse'; swapPart('op'); return; }
  aimHist.length = 0;
  track(e);
  aiming = true;
  aimStart = performance.now();
  hintOn = false; // the hint stays until the player first starts aiming
  cv.setPointerCapture(e.pointerId);
});
addEventListener('pointerup', e => {
  if (!aiming) return;
  aiming = false;
  track(e);
  if (pointerType === 'touch' && !below) steadyAim();
  if (!below) fire();
  else if (!cancelLearned) { cancelLearned = true; try { localStorage.setItem('arithmajig-cancel-tip', '1'); } catch (err) {} }
  if (pointerType === 'touch') below = false;
});
addEventListener('pointercancel', () => { aiming = false; });
// Right click swaps for mouse users only; a long press on a touch screen also fires
// contextmenu, so that is blocked without swapping.
wrap.addEventListener('contextmenu', e => { e.preventDefault(); if (pointerType === 'mouse' && !paused()) swap(); });
addEventListener('keydown', e => {
  sfx('init');
  if (e.code === 'Escape') { if (screen === 'game') show('options'); else if (screen === 'options') closeOptions(); else if (SUBS.includes(screen)) show('options'); else if (screen === 'levels') show('title'); return; }
  if (paused() || (e.target.closest && e.target.closest('button'))) return;
  if (e.code === 'Space') { e.preventDefault(); swap(); }
  if (e.code === 'KeyQ') swapPart('op');
  if (e.code === 'KeyE') swapPart('k');
  if (e.code === 'Enter' || e.code === 'ArrowUp') fire();
  if (/Arrow/.test(e.code)) { pointerType = 'keyboard'; below = false; hintOn = false; }
  if (e.code === 'ArrowLeft') aim = clampAim(aim - 0.05);
  if (e.code === 'ArrowRight') aim = clampAim(aim + 0.05);
  if (e.code === 'KeyM') toggleMute();
});

// ---------- Screens: title, game, options ----------
let screen = 'title', optionsFrom = 'game';
function paused() { return screen !== 'game'; }
// Background picker and instructions open from Options and return there.
const SUBS = ['backgrounds', 'help'];
function show(name) {
  if (name === 'options' && !SUBS.includes(screen)) optionsFrom = screen;
  screen = name;
  for (const id of ['title', 'options', 'levels', 'result', ...SUBS]) $(id).hidden = name !== id;
  $('gear').hidden = name !== 'game';
  aiming = false;
  if (name === 'title') renderTitle();
  if (name === 'levels') renderLevels();
  if (name === 'backgrounds') renderBackdrops();
  if (name === 'options') {
    const puzzle = S && S.mode === 'puzzle' && optionsFrom !== 'title' && optionsFrom !== 'levels';
    renderOps();
    $('to-bg').hidden = puzzle;
    $('resume').textContent = optionsFrom === 'game' ? 'Resume' : 'Back';
    $('ops-group').hidden = puzzle;
    $('new').hidden = puzzle || optionsFrom !== 'game';
    $('retry').hidden = !puzzle;
    $('to-levels').hidden = !puzzle;
    $('to-title').hidden = optionsFrom === 'title';
  }
}
function closeOptions() { show(optionsFrom); }
const inProgress = () => S && !S.over && (S.level > 1 || S.stats.shots > 0);
function renderTitle() {
  const going = inProgress();
  $('continue').hidden = !going;
  $('play').textContent = going ? 'New arcade game' : 'Arcade';
  $('play').className = going ? 'alt' : '';
  renderStarts();
}
function toggleMute() {
  if (!window.Sound) return;
  window.Sound.toggle();
  renderSound();
}
function renderSound() {
  const on = !(window.Sound && window.Sound.muted);
  $('mute').setAttribute('aria-pressed', on);
  $('mute').textContent = on ? 'Sound on' : 'Sound off';
}
function renderBackdrops() {
  const el = $('backdrops');
  const lock = '<svg viewBox="0 0 24 24" width="1.6em" height="1.6em" fill="currentColor"><path d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V8a3 3 0 0 0-6 0z"/></svg>';
  el.innerHTML = [{ id: 'auto', name: 'Change each level' }, ...BACKDROPS].map((b, i) => {
    if (b.id === 'auto') return `<button class="bd" data-bd="auto" aria-label="${b.name}" title="${b.name}"><span>Auto</span></button>`;
    if (!backdropOpen(b.id)) return `<button class="bd locked" disabled aria-label="Locked: beat arcade level ${i - 1}" title="Beat arcade level ${i - 1}">${lock}<span>Level ${i - 1}</span></button>`;
    return `<button class="bd" data-bd="${b.id}" aria-label="${b.name}" title="${b.name}" style="background-image:url(assets/${b.id}.jpg)"><span>${b.name}</span></button>`;
  }).join('');
  const pick = backdropPick === 'auto' || backdropOpen(backdropPick) ? backdropPick : 'auto';
  el.querySelectorAll('[data-bd]').forEach(b => b.setAttribute('aria-pressed', b.dataset.bd === pick));
}
function renderOps() {
  document.querySelectorAll('[data-op]').forEach(el => el.setAttribute('aria-pressed', S.ops.includes(el.dataset.op)));
  document.querySelectorAll('[data-num]').forEach(el => el.setAttribute('aria-pressed', numsOn(el.dataset.num)));
  $('opsnote').textContent = S.ops.length === 1 && S.ops[0] === PLACE ? 'Only new bubbles: shoot numbered bubbles and match them.' : '';
}
document.querySelectorAll('[data-op]').forEach(el => el.addEventListener('click', () => {
  const op = el.dataset.op;
  S.ops = S.ops.includes(op) ? S.ops.filter(o => o !== op) : CONFIG.ops.filter(o => o === op || S.ops.includes(o));
  if (!S.ops.length) S.ops = [PLACE]; // something always has to be shootable
  // negatives follow −, fractions follow ÷, until changed with their own toggles
  if (op === '−') S.neg = S.ops.includes('−');
  if (op === '÷') S.frac = S.ops.includes('÷');
  if (!S.over && !shot) { S.cur = firstBullet(); S.next = makeNext(S.cur); }
  renderOps(); ui();
}));
$('backdrops').addEventListener('click', e => {
  const b = e.target.closest('[data-bd]'); if (!b) return;
  backdropPick = b.dataset.bd;
  try { localStorage.setItem('arithmajig-bg', backdropPick); } catch (err) {}
  sfx('toggle'); renderBackdrops();
});
document.querySelectorAll('[data-num]').forEach(el => el.addEventListener('click', () => {
  const kind = el.dataset.num;
  S[kind] = !numsOn(kind);
  if (!S.over && !shot) { S.cur = firstBullet(); S.next = makeNext(S.cur); }
  sfx('toggle'); renderOps(); ui();
}));
$('gear').addEventListener('click', () => show('options'));
$('continue').addEventListener('click', () => { sfx('init'); show('game'); });
$('play').addEventListener('click', () => { sfx('init'); newGame(startPick); show('game'); });
$('start-seg').addEventListener('click', e => {
  const b = e.target.closest('[data-start]'); if (!b) return;
  startPick = +b.dataset.start; sfx('toggle'); renderStarts();
});
$('to-puzzles').addEventListener('click', () => { sfx('init'); show('levels'); });
$('to-options').addEventListener('click', () => show('options'));
$('resume').addEventListener('click', closeOptions);
$('to-bg').addEventListener('click', () => { sfx('toggle'); show('backgrounds'); });
$('to-help').addEventListener('click', () => { sfx('toggle'); show('help'); });
document.querySelectorAll('.back').forEach(b => b.addEventListener('click', () => show('options')));
$('new').addEventListener('click', () => { newGame(S.start || 1); show('game'); });
$('retry').addEventListener('click', () => startPuzzle(S.id));
$('to-levels').addEventListener('click', () => { leavePuzzle(); show('levels'); });
$('to-title').addEventListener('click', () => { leavePuzzle(); show('title'); });
$('levels-back').addEventListener('click', () => show('title'));
$('level-groups').addEventListener('click', e => { const b = e.target.closest('.lvl'); if (b && !b.disabled) { sfx('init'); startPuzzle(b.dataset.id); } });
$('r-next').addEventListener('click', e => startPuzzle(e.currentTarget.dataset.id));
$('r-retry').addEventListener('click', () => startPuzzle(S.id));
$('r-quit').addEventListener('click', () => { leavePuzzle(); show('levels'); });
function renderAssist() { document.querySelectorAll('[data-assist]').forEach(el => el.setAttribute('aria-pressed', +el.dataset.assist === assist)); }
renderAssist();
$('assist').addEventListener('click', e => {
  const b = e.target.closest('[data-assist]'); if (!b) return;
  assist = +b.dataset.assist;
  try { localStorage.setItem('arithmajig-assist', assist); } catch (err) {}
  sfx('toggle'); renderAssist();
});
$('mute').addEventListener('click', () => { sfx('init'); toggleMute(); });

// ---------- Fit the game to the screen ----------
function fit() {
  const st = $('stage'), cs = getComputedStyle(st);
  const aw = st.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const ah = st.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  // fit the width first; if that leaves the screen taller than the game, grow the gap
  setExtra(0);
  setExtra(Math.round(Math.max(0, Math.min(MAX_EXTRA, ah * W / aw - H))));
  const scale = Math.max(0.3, Math.min(aw / W, ah / H));
  const changed = cv.dataset.h != H;
  cv.dataset.h = H;
  wrap.style.width = W * scale + 'px';
  wrap.style.height = H * scale + 'px';
  $('gear').style.width = HUD / W * 100 + '%'; $('gear').style.height = HUD / H * 100 + '%';
  const px = Math.min(4, scale * dpr);
  if (Math.abs(px - PX) > 0.02 || changed) {
    PX = px;
    cv.width = Math.round(W * PX); cv.height = Math.round(H * PX);
    buildStatic();
  }
}
// Phones report new sizes late after rotating or toolbar changes, so fit again shortly after.
let refitTimer = 0;
function refit() { fit(); clearTimeout(refitTimer); refitTimer = setTimeout(fit, 300); }
addEventListener('resize', refit);
if (window.visualViewport) visualViewport.addEventListener('resize', refit);
// A phone can throw away canvas memory while the tab is in the background: the board then
// stops drawing and the aiming line smears. Rebuild every layer when the page comes back.
// Also undo any page scroll, which can push the top of the game off screen.
function refresh() { PX = 0; scrollTo(0, 0); refit(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
addEventListener('pageshow', refresh);
addEventListener('orientationchange', refresh);
cv.addEventListener('contextrestored', refresh);
addEventListener('scroll', () => { if (scrollY || scrollX) scrollTo(0, 0); });

// ---------- Boot (keeps the game across page reloads in the viewer) ----------
function start(data) {
  if (!data || !data.rows) { try { data = JSON.parse(localStorage.getItem('arithmajig-save')); } catch (e) { data = null; } }
  if (data && data.mode === 'puzzle') data = null;
  if (!data || !data.rows) { try { data = JSON.parse(localStorage.getItem('arithmajig-save')); } catch (e) { data = null; } }
  // games saved with a shorter well get empty rows added at the bottom
  if (data && data.rows) while (data.rows.length < CONFIG.maxRows) data.rows.push(makeRow(!data.rows[data.rows.length - 1].shift, false));
  if (data && data.rows && data.rows.length === CONFIG.maxRows && data.level && data.stats) {
    S = data;
    if (S.combo == null) S.combo = 0;
    if (!S.ops) S.ops = [...CONFIG.defaultOps];
    if (!S.ops.length) S.ops = [PLACE];
    if (!S.next) S.next = makeNext(S.cur);
    if (S.over) S.overAt = -1;
    ui();
  } else newGame();
  fit();
  renderSound();
  show('title');
  requestAnimationFrame(frame);
}
window.claude?.hot?.snapshot?.(() => S);
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
}
