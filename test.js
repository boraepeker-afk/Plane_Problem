// Self-check: node test.js
const assert = require('assert');
const { STRATEGIES, steffen, allSeats, average } = require('./sim.js');

const R = 20;
for (const [key, s] of Object.entries(STRATEGIES)) {
  const order = s.make(R, Math.random);
  const ids = new Set(order.map((x) => x.row * 6 + x.seat));
  assert.strictEqual(ids.size, allSeats(R).length, `${key} must seat every passenger exactly once`);
}

// First Steffen passengers: F windows of the last row, then 2 rows ahead.
assert.deepStrictEqual(steffen(6).slice(0, 4), [{ row: 5, seat: 5 }, { row: 3, seat: 5 }, { row: 1, seat: 5 }, { row: 5, seat: 0 }]);

const times = Object.fromEntries(Object.entries(STRATEGIES).map(([k, s]) => [k, average(s.make, R, 40)]));
console.table(times);
assert(times.steffen < times.random, 'Steffen should beat random');
assert(times.wilma < times.random, 'WilMA should beat random');
assert(times.frontToBack > times.random, 'front-to-back should be worst-ish');
console.log('ok');
