// Boarding simulation. Pure logic, no DOM, so it runs in the browser and in Node (test.js).
// Seats per row: A B C | aisle | D E F. Row 0 is the front, next to the door.

const SEAT_LETTERS = 'ABCDEF';
const SHUFFLE_COST = 4; // seconds lost per seated passenger who must stand up to let you in

// Seeded random numbers, so every strategy can face the exact same passengers and bags.
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(a, r) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function allSeats(R) {
  const out = [];
  for (let row = 0; row < R; row++) for (let seat = 0; seat < 6; seat++) out.push({ row, seat });
  return out;
}

// 0 = window (A/F), 1 = middle (B/E), 2 = aisle (C/D)
const kind = (seat) => [0, 1, 2, 2, 1, 0][seat];

// Shuffle everyone, then sort by group. Sort is stable, so order inside a group stays random.
function byGroups(R, groupOf, r) {
  return shuffle(allSeats(R), r)
    .map((x) => [groupOf(x), x])
    .sort((a, b) => a[0] - b[0])
    .map((p) => p[1]);
}

// Steffen (2008): windows before middles before aisles; every other row, back to front;
// one side of the plane, then the other. Neighbours in line are 2 rows apart, so they can all
// stow bags at the same time.
function steffen(R) {
  const order = [];
  for (const k of [0, 1, 2])
    for (const parity of [0, 1])
      for (const seat of [5 - k, k])
        for (let row = R - 1 - parity; row >= 0; row -= 2) order.push({ row, seat });
  return order;
}

const STRATEGIES = {
  random: { name: 'Random (no assigned groups)', make: (R, r) => shuffle(allSeats(R), r) },
  backToFront: { name: 'Back-to-front (4 zones)', make: (R, r) => byGroups(R, (x) => -Math.floor(x.row / (R / 4)), r) },
  frontToBack: { name: 'Front-to-back (4 zones)', make: (R, r) => byGroups(R, (x) => Math.floor(x.row / (R / 4)), r) },
  wilma: { name: 'WilMA (window, middle, aisle)', make: (R, r) => byGroups(R, (x) => kind(x.seat), r) },
  pyramid: { name: 'Reverse pyramid', make: (R, r) => byGroups(R, (x) => kind(x.seat) + (x.row >= R / 2 ? 0 : 1), r) },
  steffen: { name: 'Steffen method', make: (R) => steffen(R) },
};

function makeSim(order, R, seed, noBags = false) {
  const r = rng(seed);
  // Bag time per seat depends only on the seed, not on the boarding order: a fair race.
  const bags = allSeats(R).map(() => (r() < 0.2 ? 0 : 3 + Math.floor(r() * 8)));
  const pax = order.map((x, i) => ({
    row: x.row, seat: x.seat, i, pos: -1, phase: 'queue', t: 0,
    bag: noBags ? 0 : bags[x.row * 6 + x.seat],
  }));
  return {
    R, pax, next: 0, time: 0, done: 0,
    aisle: Array(R).fill(null),
    seated: Array.from({ length: R }, () => Array(6).fill(null)),
  };
}

function blockers(s, q) {
  const between = q.seat < 3 ? [q.seat + 1, 2] : [3, q.seat - 1];
  let n = 0;
  for (let k = between[0]; k <= between[1]; k++) if (s.seated[q.row][k]) n++;
  return n;
}

// One tick = roughly one second. Returns true when everyone is seated.
function step(s) {
  if (s.done === s.pax.length) return true;
  s.time++;
  // Walk from the back so a person can step into a spot freed this same tick.
  for (let p = s.R - 1; p >= 0; p--) {
    const q = s.aisle[p];
    if (!q) continue;
    if (q.phase === 'walk') {
      if (q.pos === q.row) { q.phase = 'stow'; q.t = q.bag; }
      else if (!s.aisle[p + 1]) { s.aisle[p] = null; s.aisle[p + 1] = q; q.pos++; }
    } else if (q.phase === 'stow') {
      if (q.t > 0) q.t--;
      else { q.phase = 'shuffle'; q.t = blockers(s, q) * SHUFFLE_COST; }
    } else if (q.phase === 'shuffle') {
      if (q.t > 0) q.t--;
      else { q.phase = 'seated'; s.seated[q.row][q.seat] = q; s.aisle[p] = null; s.done++; }
    }
  }
  if (!s.aisle[0] && s.next < s.pax.length) {
    const q = s.pax[s.next++];
    q.pos = 0; q.phase = 'walk'; s.aisle[0] = q;
  }
  return false;
}

function runToEnd(order, R, seed, noBags) {
  const s = makeSim(order, R, seed, noBags);
  while (!step(s)) if (s.time > 1e6) throw new Error('simulation stuck');
  return s.time;
}

// Average boarding time over many planes full of different passengers.
function average(makeOrder, R, trials, noBags) {
  let sum = 0;
  for (let t = 1; t <= trials; t++) sum += runToEnd(makeOrder(R, rng(t * 7919)), R, t, noBags);
  return sum / trials;
}

if (typeof module !== 'undefined') module.exports = { STRATEGIES, steffen, allSeats, runToEnd, average, makeSim, step, SEAT_LETTERS };
