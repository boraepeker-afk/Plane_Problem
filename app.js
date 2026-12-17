// Page wiring. The model itself lives in sim.js.
const R = 20;
const $ = (id) => document.getElementById(id);
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
const lane = (seat) => (seat < 3 ? seat : seat + 1); // aisle sits between C and D
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// ---------- 1. Guess ----------
let guess = null;
try { guess = localStorage.getItem('guess'); } catch (e) {}
$('guess').innerHTML = Object.entries(STRATEGIES)
  .map(([k, s]) => `<label><input type="radio" name="g" value="${k}" ${guess === k ? 'checked' : ''}> ${s.name}</label>`).join('');
$('guess').onchange = (e) => {
  guess = e.target.value;
  try { localStorage.setItem('guess', guess); } catch (err) {}
};

// ---------- 2. Animated plane ----------
const canvas = $('plane'), ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height, X0 = 70, CW = (W - X0 - 16) / R, LH = (H - 30) / 7, Y0 = 15;
const hue = (q, n) => `hsl(${(q.i / n) * 280}, 75%, 55%)`;
let sim, playing = false, customOrder = null, seedCounter = 1;

$('strategy').innerHTML = Object.entries(STRATEGIES).map(([k, s]) => `<option value="${k}">${s.name}</option>`).join('')
  + '<option value="custom">My line-up (section 6)</option>';
$('strategy').value = 'backToFront';

function reset() {
  const key = $('strategy').value;
  const seed = seedCounter++;
  const order = key === 'custom' ? completeOrder(customOrder || [], rng(seed)) : STRATEGIES[key].make(R, rng(seed * 7919));
  sim = makeSim(order, R, seed, $('nobags').checked);
  draw();
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = css('--body');
  ctx.beginPath(); ctx.roundRect(X0 - 8, 4, W - X0, H - 8, 40); ctx.fill();
  ctx.font = '13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const n = sim.pax.length;
  for (let s = 0; s < 6; s++) {
    ctx.fillStyle = css('--muted');
    ctx.fillText(SEAT_LETTERS[s], X0 - 20, Y0 + lane(s) * LH + LH / 2);
    for (let r = 0; r < R; r++) {
      const q = sim.seated[r][s];
      ctx.fillStyle = q ? hue(q, n) : css('--seat');
      ctx.beginPath(); ctx.roundRect(X0 + r * CW + 2, Y0 + lane(s) * LH + 2, CW - 4, LH - 4, 5); ctx.fill();
    }
  }
  for (let r = 0; r < R; r++) { ctx.fillStyle = css('--muted'); ctx.fillText(r + 1, X0 + r * CW + CW / 2, Y0 + 3 * LH + LH / 2); }
  // Door + queue
  ctx.fillStyle = css('--fg'); ctx.fillText('door', 26, Y0 + 3 * LH - 8); ctx.fillText('→', 26, Y0 + 3 * LH + 10);
  for (const q of sim.aisle) {
    if (!q) continue;
    const x = X0 + q.pos * CW + CW / 2, y = Y0 + 3 * LH + LH / 2;
    ctx.fillStyle = hue(q, n);
    ctx.beginPath(); ctx.arc(x, y, LH * 0.36, 0, 7); ctx.fill();
    if (q.phase !== 'walk') {
      ctx.strokeStyle = q.phase === 'stow' ? '#f59e0b' : '#dc2626'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, LH * 0.46, 0, 7); ctx.stroke();
    }
  }
  $('clock').textContent = fmt(sim.time);
  $('seated').textContent = sim.done;
  $('queue').textContent = n - sim.next;
}

function loop() {
  if (!playing) return;
  for (let i = 0; i < +$('speed').value / 4 + 0.25; i++) if (step(sim)) { playing = false; $('play').textContent = '▶ Play'; break; }
  draw();
  if (playing) setTimeout(() => requestAnimationFrame(loop), 1000 / Math.min(+$('speed').value * 4, 60));
}
$('play').onclick = () => {
  if (sim.done === sim.pax.length) reset();
  playing = !playing;
  $('play').textContent = playing ? '⏸ Pause' : '▶ Play';
  loop();
};
$('reset').onclick = () => { playing = false; $('play').textContent = '▶ Play'; reset(); };
$('strategy').onchange = $('nobags').onchange = $('reset').onclick;
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);

// ---------- 4. Race ----------
const TRIALS = 40;
function bars(results) {
  const max = Math.max(...results.map((r) => r.t)), min = Math.min(...results.map((r) => r.t));
  $('bars').innerHTML = results.map((r) => `<div class="bar ${r.t === min ? 'best' : ''}"><span>${r.name}</span>
    <div class="fill" style="width:${Math.max(18, (r.t / max) * 100)}%">${fmt(r.t)}</div></div>`).join('');
}
$('race').onclick = () => {
  $('verdict').textContent = 'Boarding 240 planes…';
  setTimeout(() => {
    const results = Object.entries(STRATEGIES).map(([k, s]) => ({ k, name: s.name, t: average(s.make, R, TRIALS) }))
      .sort((a, b) => a.t - b.t);
    bars(results);
    const best = results[0], rand = results.find((r) => r.k === 'random'), btf = results.find((r) => r.k === 'backToFront');
    let msg = `${best.name} wins: ${fmt(best.t)} on average, ${Math.round((1 - best.t / rand.t) * 100)}% faster than random. `
      + `Surprise: back-to-front (${fmt(btf.t)}) is slower than random (${fmt(rand.t)})! `;
    if (guess) msg += guess === best.k ? 'You guessed right! 🎉' : `You guessed ${STRATEGIES[guess].name}.`;
    $('verdict').textContent = msg;
  }, 30);
};

// ---------- 5. Fill-in-the-blanks puzzle ----------
const PR = 6;
const answer = Array.from({ length: PR }, () => Array(6));
steffen(PR).forEach((x, i) => (answer[x.row][x.seat] = i + 1));
const GIVEN = new Set([1, 2, 3, 4, 7, 13, 25, 36]);

function seatGrid(rows, cell) {
  let html = '<table class="grid"><tr><th></th>' + Array.from({ length: rows }, (_, r) => `<th>${r + 1}</th>`).join('') + '</tr>';
  for (let s = 0; s < 6; s++) {
    if (s === 3) html += `<tr class="aisle"><td></td><td colspan="${rows}">aisle · door is on the left, row 1</td></tr>`;
    html += `<tr><th>${SEAT_LETTERS[s]}</th>` + Array.from({ length: rows }, (_, r) => `<td>${cell(r, s)}</td>`).join('') + '</tr>';
  }
  return html + '</table>';
}
$('puzzle').innerHTML = seatGrid(PR, (r, s) => {
  const v = answer[r][s];
  return GIVEN.has(v) ? `<input value="${v}" readonly aria-label="Row ${r + 1} seat ${SEAT_LETTERS[s]}">`
    : `<input inputmode="numeric" data-r="${r}" data-s="${s}" aria-label="Row ${r + 1} seat ${SEAT_LETTERS[s]}">`;
});
const blanks = () => [...$('puzzle').querySelectorAll('input:not([readonly])')];
$('check').onclick = () => {
  let right = 0;
  for (const el of blanks()) {
    const ok = +el.value === answer[el.dataset.r][el.dataset.s];
    el.className = el.value ? (ok ? 'ok' : 'no') : '';
    right += ok;
  }
  $('puzzleMsg').textContent = right === blanks().length ? 'Perfect! That is the Steffen line-up. ✈️' : `${right} of ${blanks().length} blanks right. Keep going!`;
};
$('hint').onclick = () => {
  $('puzzleMsg').textContent = 'Numbers 1–3 are the F windows in rows 6, 4, 2. Then the A windows in the same rows (4–6). Then the F and A windows in rows 5, 3, 1 (7–12). Then do the same for the middle seats E and B, then the aisle seats D and C.';
};
$('answer').onclick = () => { for (const el of blanks()) el.value = answer[el.dataset.r][el.dataset.s]; $('check').onclick(); };

// ---------- 6. Your own line-up ----------
let mine = [];
function completeOrder(order, r) {
  const taken = new Set(order.map((x) => x.row * 6 + x.seat));
  return [...order, ...shuffle(allSeats(R).filter((x) => !taken.has(x.row * 6 + x.seat)), r)];
}
function renderBuilder() {
  const num = new Map(mine.map((x, i) => [x.row * 6 + x.seat, i + 1]));
  $('builder').innerHTML = seatGrid(R, (r, s) => {
    const n = num.get(r * 6 + s);
    return `<button class="${n ? 'on' : ''}" data-r="${r}" data-s="${s}" aria-label="Row ${r + 1} seat ${SEAT_LETTERS[s]}">${n || ''}</button>`;
  });
  customOrder = mine;
}
$('builder').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b || b.classList.contains('on')) return;
  mine.push({ row: +b.dataset.r, seat: +b.dataset.s });
  renderBuilder();
};
$('undo').onclick = () => { mine.pop(); renderBuilder(); };
$('clear').onclick = () => { mine = []; renderBuilder(); $('mineMsg').textContent = ''; };
$('fillSteffen').onclick = () => {
  const taken = new Set(mine.map((x) => x.row * 6 + x.seat));
  mine = [...mine, ...steffen(R).filter((x) => !taken.has(x.row * 6 + x.seat))];
  renderBuilder();
};
$('watchMine').onclick = () => {
  $('strategy').value = 'custom'; $('reset').onclick();
  $('plane').scrollIntoView({ behavior: 'smooth', block: 'center' });
  $('play').onclick();
};
$('testMine').onclick = () => {
  const t = average((R, r) => completeOrder(mine, r), R, TRIALS);
  const rand = average(STRATEGIES.random.make, R, TRIALS), st = average(STRATEGIES.steffen.make, R, TRIALS);
  $('mineMsg').textContent = `Your line-up: ${fmt(t)}. Random: ${fmt(rand)}. Steffen: ${fmt(st)}. `
    + (t <= st ? 'You matched the best known method! 🏆' : t < rand ? 'You beat random! 👏' : 'Random is still faster. Try windows first, and skip rows.');
};

renderBuilder();
reset();
