const test = require('node:test');
const assert = require('node:assert');
const A = require('../js/astro.js');
const { PLANET_DATA } = require('../js/data-planets.js');
const { STAR_DATA } = require('../js/data-stars.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);
const systems = PLANET_DATA.systems.map((s) => A.readSystem(s, PLANET_DATA.methods));
const planet = (n) => systems.flatMap((s) => s.planets).find((p) => p.name === n);

test('coordinates: the galactic centre is ahead, the north pole is up', () => {
  const c = A.fromRaDec(266.405, -28.936, 1), n = A.fromRaDec(192.859, 27.128, 1);
  near(c[0], 1, 1e-4); near(n[1], 1, 1e-4);
  // Deneb: l = 84.3, b = 2.0
  const d = A.fromRaDec(310.358, 45.28, 1), g = A.fromGalactic(84.28, 2.0, 1);
  d.forEach((v, i) => near(v, g[i], 0.002, 'Deneb'));
});

test('every planet has usable numbers', () => {
  let n = 0;
  for (const s of systems) {
    assert.ok(s.pos.every(Number.isFinite), s.name);
    assert.ok(s.star.teff > 0 && s.star.radius > 0 && s.star.lum > 0, s.name);
    for (const p of s.planets) {
      n++;
      for (const k of ['a', 'period', 'radius', 'temp']) assert.ok(p[k] > 0 && Number.isFinite(p[k]), `${p.name} ${k} ${p[k]}`);
      assert.ok(A.KIND_NAMES[p.kind]);
    }
  }
  assert.equal(n, PLANET_DATA.planets);
  assert.ok(n > 5000);
});

test('well-known worlds come out right', () => {
  const p = planet('TRAPPIST-1 e');
  assert.equal(p.kind, 'temperate');
  assert.ok(p.habitable);
  near(p.radius, 0.92, 0.03);
  assert.equal(planet('WASP-12 b').kind, 'hotgiant');
  assert.equal(planet('55 Cancri e') ? planet('55 Cancri e').kind : planet('55 Cnc e').kind, 'lava');
  const s = systems.find((x) => /^Proxima|^Proxima Cen/.test(x.name));
  near(s.dist * A.LY, 4.24, 0.03);
  assert.equal(systems.find((x) => x.name === 'TRAPPIST-1').planets.length, 7);
});

test('the habitable zone holds Earth and Mars but not Venus', () => {
  assert.ok(A.inHabitableZone(1, 1) && A.inHabitableZone(1.52, 1) && !A.inHabitableZone(0.72, 1));
});

test('star data unpacks, and Sirius is where it should be', () => {
  const buf = Buffer.from(STAR_DATA.packed, 'base64');
  assert.equal(buf.length, STAR_DATA.count * 14);
  const [i] = STAR_DATA.names.find((n) => n[1] === 'Sirius');
  const xyz = [0, 4, 8].map((o) => buf.readFloatLE(i * 14 + o));
  near(Math.hypot(...xyz), 2.64, 0.01);
  near(buf.readInt8(i * 14 + 12) / 6, 1.45, 0.1);
});

test('squeezed orbits keep their order', () => {
  const f = A.orbitScale(30);
  const r = [0.39, 0.72, 1, 1.52, 5.2, 9.5, 19, 30].map(f);
  for (let i = 1; i < r.length; i++) assert.ok(r[i] > r[i - 1] + 1.5);
  assert.equal(f(30), A.OUTER);
});

test('text reads well', () => {
  assert.equal(A.distanceText(1.3), '4.2 light years');
  assert.equal(A.distanceText(8178), '26,673 light years');
  assert.equal(A.periodText(0.7), '17 hours'.replace('17', '16.8'));
  assert.equal(A.celsius(288), '15 °C');
});
