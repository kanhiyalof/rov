const test = require('node:test');
const assert = require('node:assert');
const Music = require('../js/music.js');
const { CFG, Engine, HandMatcher } = require('../js/engine.js');
const { Loop } = require('../js/loop.js');
const Space = require('../js/space.js');
const { INSTRUMENTS } = require('../js/audio.js');

const OPEN = 0.9, PINCH = 0.1;
const hand = (id, x, y, gap = OPEN) => ({ id, pos: { x, y }, tips: [{ x, y }], gap });

function setup() {
  const log = [];
  const e = new Engine((l, c) => Music.noteForLength(l, 0, 'Minor', c), (type, d) => log.push({ type, ...d }));
  let t = 1000;
  const step = (hands, dt = 33) => e.update(hands, (t += dt));
  const hold = (hands) => { step(hands, 400); step(hands); step(hands); }; // long enough to take hold
  return { e, log, step, hold, types: () => log.map((l) => l.type) };
}

function withString() {
  const s = setup();
  s.hold([hand('L', 0.3, 0.2, PINCH), hand('R', 0.7, 0.2, PINCH)]);
  s.step([hand('L', 0.3, 0.2), hand('R', 0.7, 0.2)]);
  s.log.length = 0;
  return s;
}

test('two pinches pull a string, letting go fixes it', () => {
  const { e, step, hold, types } = setup();
  hold([hand('L', 0.45, 0.2, PINCH), hand('R', 0.55, 0.2, PINCH)]);
  step([hand('L', 0.3, 0.2, PINCH), hand('R', 0.7, 0.2, PINCH)]);
  assert.ok(Math.abs(e.length(e.strings[0]) - 0.4) < 1e-9);
  step([hand('L', 0.2, 0.3), hand('R', 0.8, 0.3)]);
  assert.ok(Math.abs(e.length(e.strings[0]) - 0.4) < 1e-9, 'opening the hands does not drag the ends');
  assert.deepEqual(types().slice(-3), ['pull', 'half', 'fixed']);
});

test('one pinch alone does nothing', () => {
  const { e, hold } = setup();
  hold([hand('L', 0.3, 0.2, PINCH), hand('R', 0.7, 0.2)]);
  assert.equal(e.strings.length, 0);
});

test('a fast flick that jumps over the string plays it once, harder when faster', () => {
  const { log, step } = withString();
  step([hand('R', 0.5, 0.05)], 400); step([hand('R', 0.5, 0.1)]); step([hand('R', 0.5, 0.4)]);
  const fast = log.filter((l) => l.type === 'pluck');
  assert.equal(fast.length, 1);
  step([hand('R', 0.5, 0.21)], 100); step([hand('R', 0.5, 0.18)], 33);
  const all = log.filter((l) => l.type === 'pluck');
  assert.equal(all.length, 2);
  assert.ok(all[1].velocity < all[0].velocity);
});

test('passing beside the string, creeping over it, or reappearing across it is silent', () => {
  const { log, step } = withString();
  step([hand('R', 0.9, 0.1)], 400); step([hand('R', 0.9, 0.3)]);
  step([hand('R', 0.5, 0.199)], 280); step([hand('R', 0.5, 0.201)]);
  step([hand('R', 0.5, 0.1)], 280); step([hand('R', 0.5, 0.4)], 280);
  assert.equal(log.filter((l) => l.type === 'pluck').length, 0);
});

test('while one hand still holds the string, the other can play it and pitch follows length', () => {
  const { e, log, step, hold } = setup();
  hold([hand('L', 0.2, 0.2, PINCH), hand('R', 0.8, 0.2, PINCH)]);
  const low = e.strings[0].note;
  step([hand('L', 0.2, 0.1), hand('R', 0.8, 0.2, PINCH)]);
  step([hand('L', 0.3, 0.1), hand('R', 0.4, 0.2, PINCH)], 100);
  assert.ok(e.strings[0].note > low, 'shorter is higher');
  step([hand('L', 0.3, 0.3), hand('R', 0.4, 0.2, PINCH)]);
  assert.equal(log.at(-1).type, 'pluck');
});

test('an end can be picked up again, and pushing the ends together deletes the string', () => {
  const { e, step, hold, types } = withString();
  hold([hand('R', 0.71, 0.2, PINCH)]);
  step([hand('R', 0.32, 0.2, PINCH)]);
  step([hand('R', 0.32, 0.2)]);
  assert.equal(e.strings.length, 0);
  assert.deepEqual(types().filter((t) => t === 'grab' || t === 'remove'), ['grab', 'remove']);
});

test('pinching the middle bends, letting go plucks', () => {
  const { e, log, step, hold } = withString();
  hold([hand('R', 0.5, 0.2, PINCH)]);
  step([hand('R', 0.5, 0.3, PINCH)]);
  assert.ok(e.bendAmount(e.strings[0]) > 1.5);
  step([hand('R', 0.5, 0.3)]);
  assert.equal(log.at(-1).type, 'pluck');
  assert.equal(e.bendAmount(e.strings[0]), 0);
});

test('a hand that drops out briefly keeps hold; one that leaves lets go', () => {
  const { e, step, hold } = setup();
  hold([hand('L', 0.3, 0.2, PINCH), hand('R', 0.7, 0.2, PINCH)]);
  step([hand('L', 0.3, 0.2, PINCH)], 200);
  assert.equal(e.strings[0].holdB, 'R');
  step([hand('L', 0.3, 0.2, PINCH)], 200);
  assert.equal(e.strings[0].holdB, null);
});

test('fingers closing during a flick do not grab the string', () => {
  const { e, step, types } = withString();
  step([hand('R', 0.66, 0.1)], 400);
  for (const y of [0.15, 0.21, 0.27, 0.33]) step([hand('R', 0.66, y, PINCH)]);
  step([hand('R', 0.66, 0.36)]);
  assert.ok(!types().includes('grab') && !types().includes('bend'));
  assert.ok(Math.abs(e.length(e.strings[0]) - 0.4) < 1e-9);
});

test('a mouse drag draws a string, a plain click leaves nothing', () => {
  const { e, step } = setup();
  const m = (x, y, gap) => ({ ...hand('m', x, y, gap), solo: true });
  step([m(0.2, 0.2, 0)]); step([m(0.6, 0.2, 0)]); step([m(0.6, 0.2, 1)]);
  assert.equal(e.strings.length, 1);
  step([m(0.2, 0.4, 0)]); step([m(0.2, 0.4, 1)]);
  assert.equal(e.strings.length, 1);
});

test('hands keep their id when the tracker swaps their order', () => {
  const lm = (x) => Array.from({ length: 21 }, (_, i) => ({ x: x + i * 0.002, y: 0.2 + (i % 4) * 0.02 }));
  const m = new HandMatcher();
  const [a, b] = m.update([lm(0.2), lm(0.7)], 0);
  const [c, d] = m.update([lm(0.69), lm(0.22)], 33);
  assert.equal(c.id, b.id);
  assert.equal(d.id, a.id);
});

test('length and note round-trip in every scale', () => {
  for (const scale of Object.keys(Music.SCALES)) for (let key = 0; key < 12; key++) {
    for (const n of Music.scaleRun(key, scale, 52, 6)) {
      if (n <= Music.HIGH) assert.equal(Music.noteForLength(Music.lengthForNote(n), key, scale), n);
    }
  }
});

test('loop repeats, layers, and never plays an event twice', () => {
  const l = new Loop();
  l.press(10); l.add({ n: 1 }, 10.5); l.press(12);
  assert.deepEqual(l.due(12.4), []);
  assert.deepEqual(l.due(12.6).map((e) => e.when), [12.5]);
  assert.deepEqual(l.due(16.6).map((e) => e.when), [14.5, 16.5]);
  l.due(17.1); // the player always schedules slightly ahead
  l.press(17); l.add({ n: 2 }, 17); l.press(17.5);
  assert.deepEqual(l.due(19.2).map((e) => e.n), [1, 2]);
  const empty = new Loop();
  empty.press(0); empty.press(5);
  assert.equal(empty.state, 'idle');
});

test('instruments are in tune and never clip', () => {
  const sr = 48000;
  for (const [name, { make }] of Object.entries(INSTRUMENTS)) for (const f of [130.81, 440, 1046.5]) {
    const d = make(sr, f);
    let peak = 0;
    for (const v of d) { assert.ok(Number.isFinite(v)); peak = Math.max(peak, Math.abs(v)); }
    assert.ok(peak <= 0.85, name);
    // Energy at the target frequency should beat a quarter-tone either side.
    const power = (g) => {
      let re = 0, im = 0;
      for (let i = 9600; i < 9600 + 48000; i++) {
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i - 9600)) / 48000);
        re += w * d[i] * Math.cos((2 * Math.PI * g * i) / sr); im += w * d[i] * Math.sin((2 * Math.PI * g * i) / sr);
      }
      return re * re + im * im;
    };
    let best = 0, at = 0;
    for (let c = -50; c <= 50; c += 5) { const p = power(f * 2 ** (c / 1200)); if (p > best) { best = p; at = c; } }
    assert.ok(Math.abs(at) <= 10, `${name} at ${f} Hz is ${at} cents off`);
  }
});

test('constellations keep their true shape and every line is long enough to play', () => {
  for (const box of [{ x: 0.12, y: 0.07, w: 0.76, h: 0.36 }, { x: 0.12, y: 0.28, w: 0.76, h: 0.8 }]) {
    for (const c of Space.CONSTELLATIONS) {
      const { lines } = Space.chart(c, box);
      for (const [i, [a, b]] of lines.entries()) {
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= CFG.minLength, `${c.name} ${c.lines[i]}`);
        for (const p of [a, b]) {
          assert.ok(p.x >= box.x - 1e-9 && p.x <= box.x + box.w + 1e-9 && p.y >= box.y - 1e-9 && p.y <= box.y + box.h + 1e-9);
        }
      }
    }
  }
  // Orion as seen from the northern hemisphere: Betelgeuse upper left, Rigel lower right.
  const [, , [betelgeuse], , , , , [, rigel]] = Space.chart(Space.CONSTELLATIONS[0], { x: 0, y: 0, w: 1, h: 1 }).lines;
  assert.ok(betelgeuse.x < rigel.x && betelgeuse.y < rigel.y);
});
