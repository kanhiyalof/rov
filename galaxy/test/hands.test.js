const test = require('node:test');
const assert = require('node:assert');
const { Hands } = require('../js/hands.js');

// A hand whose pinch point is at x, y; `open` sets the gap between thumb and index.
function hand(x, y, open) {
  const lm = Array.from({ length: 21 }, () => ({ x, y: y + 0.05 }));
  const g = open ? 0.05 : 0.005;
  lm[0] = { x, y: y + 0.15 }; lm[9] = { x, y: y + 0.05 }; lm[5] = { x: x - 0.02, y: y + 0.05 }; lm[17] = { x: x + 0.04, y: y + 0.06 };
  lm[4] = { x: x - g, y }; lm[8] = { x: x + g, y };
  return lm;
}
function run(frames, dt = 33) {
  const h = new Hands(), total = { x: 0, y: 0, zoom: 1, taps: [] };
  frames.forEach((f, i) => {
    const r = h.update(f, 1000 + i * dt);
    total.x += r.turn.x; total.y += r.turn.y; total.zoom *= r.zoom; total.taps.push(...r.taps);
  });
  return total;
}
const steps = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));

test('an open hand does nothing', () => {
  const r = run(steps(20, (t) => [hand(0.2 + t * 0.5, 0.3, true)]));
  assert.deepEqual([r.x, r.y, r.zoom, r.taps.length], [0, 0, 1, 0]);
});
test('pinch and move turns the view, and is not a tap', () => {
  const r = run([...steps(20, (t) => [hand(0.3 + t * 0.3, 0.3, false)]), [hand(0.6, 0.3, true)]]);
  assert.ok(r.x > 0.2 && r.x < 0.31, r.x);
  assert.equal(r.zoom, 1);
  assert.equal(r.taps.length, 0);
});
test('two pinches moving apart zoom in, together zoom out', () => {
  const pull = (a, b) => run(steps(25, (t) => { const d = a + (b - a) * t; return [hand(0.5 - d, 0.3, false), hand(0.5 + d, 0.3, false)]; }));
  assert.ok(pull(0.15, 0.35).zoom < 0.55);
  assert.ok(pull(0.35, 0.15).zoom > 1.8);
  assert.equal(pull(0.15, 0.35).taps.length, 0);
});
test('a quick pinch selects', () => {
  const r = run([[hand(0.4, 0.2, true)], [hand(0.4, 0.2, false)], [hand(0.4, 0.2, false)], [hand(0.4, 0.2, true)]]);
  assert.equal(r.taps.length, 1);
  assert.ok(Math.abs(r.taps[0].x - 0.4) < 0.01);
});
test('adding a second hand does not make the view jump', () => {
  const r = run([...steps(8, () => [hand(0.3, 0.3, false)]), ...steps(8, () => [hand(0.3, 0.3, false), hand(0.7, 0.3, false)]), ...steps(8, () => [hand(0.7, 0.3, false)])]);
  assert.ok(Math.abs(r.x) < 0.001 && Math.abs(r.zoom - 1) < 0.001);
});
