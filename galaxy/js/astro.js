// Astronomy without graphics: coordinates, star colours, planet types, facts.
// Positions are in parsecs with the Sun at 0,0,0. +x points to the centre of the
// galaxy, +y to its north pole, and -z in the direction the Sun is travelling.
(function (root) {
  const RAD = Math.PI / 180;
  const LY = 3.26156;            // light years in a parsec
  const CENTRE = 8178;           // parsecs from the Sun to the middle of the galaxy
  const SUN_K = 5772;

  // Rotation from equatorial (J2000) to galactic axes.
  const M = [
    [-0.0548755604, -0.8734370902, -0.4838350155],
    [0.4941094279, -0.4448296300, 0.7469822445],
    [-0.8676661490, -0.1980763734, 0.4559837762],
  ];
  function fromEquatorial(x, y, z) {
    const [gx, gy, gz] = M.map((r) => r[0] * x + r[1] * y + r[2] * z);
    return [gx, gz, -gy];
  }
  function fromRaDec(ra, dec, dist) {
    const c = Math.cos(dec * RAD) * dist;
    return fromEquatorial(c * Math.cos(ra * RAD), c * Math.sin(ra * RAD), Math.sin(dec * RAD) * dist);
  }
  function fromGalactic(l, b, dist) {
    const c = Math.cos(b * RAD) * dist;
    return [c * Math.cos(l * RAD), Math.sin(b * RAD) * dist, -c * Math.sin(l * RAD)];
  }

  // Colour of a glowing body, 0..1 RGB (Tanner Helland's fit, softened towards white
  // the way stars look through a telescope).
  function starColor(kelvin) {
    const t = Math.max(1800, Math.min(30000, kelvin)) / 100;
    const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
    const g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * Math.pow(t - 60, -0.0755);
    const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305;
    return [r, g, b].map((v) => Math.max(0, Math.min(255, v)) / 255);
  }
  // Ballesteros' formula: temperature from B-V colour index.
  const colorToKelvin = (bv) => 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));

  function starType(k) {
    if (!k) return 'Star';
    if (k > 30000) return 'Pulsar or very hot star';
    if (k > 10000) return 'Blue star';
    if (k > 7500) return 'White star';
    if (k > 6000) return 'Yellow-white star';
    if (k > 5200) return 'Yellow star, like the Sun';
    if (k > 3900) return 'Orange dwarf';
    if (k > 2300) return 'Red dwarf';
    return 'Brown dwarf';
  }

  // ---- filling gaps. Anything guessed is marked, and the page says so ----
  function guessRadius(mass) { // Chen & Kipping 2017, in Earths
    if (mass < 2) return Math.pow(mass, 0.28);
    if (mass < 130) return 0.81 * Math.pow(mass, 0.59);
    return Math.min(14.3, 17.7 * Math.pow(mass, -0.044));
  }

  // One system from PLANET_DATA, with the gaps filled in.
  function readSystem(row, methods) {
    const [name, ra, dec, dist, teff, radius, mass, two, list] = row;
    const m = mass || 1;
    const star = {
      name, dist, two: !!two, teff: teff || (m < 0.6 ? 3400 : m < 0.9 ? 4900 : SUN_K), mass: m,
      radius: radius || Math.pow(m, 0.85), known: { teff: !!teff, radius: !!radius, mass: !!mass },
    };
    star.lum = star.radius ** 2 * (star.teff / SUN_K) ** 4;
    const planets = list.map((p, i) => {
      const [pname, period, a, e, r, pm, teq, method, year] = p;
      const orbit = a || (period ? Math.cbrt(m * (period / 365.25) ** 2) : 0.05 * (i + 1) ** 2);
      const out = {
        name: pname, star: name, a: orbit, e: Math.min(0.92, e || 0),
        period: period || 365.25 * Math.sqrt(orbit ** 3 / m),
        radius: r || (pm ? guessRadius(pm) : 1), mass: pm, method: methods[method], year,
        temp: teq || 278.5 * Math.pow(star.lum, 0.25) / Math.sqrt(orbit),
        known: { a: !!a, period: !!period, radius: !!r, temp: !!teq },
      };
      out.kind = kindOf(out);
      out.habitable = inHabitableZone(orbit, star.lum) && out.radius < 1.8;
      return out;
    });
    planets.sort((p, q) => p.a - q.a);
    return { name, ra, dec, dist, star, planets, pos: fromRaDec(ra, dec, dist) };
  }

  function habitableZone(lum) { // simple flux limits: 1.1 and 0.35 times Earth's sunlight
    return [Math.sqrt(lum / 1.1), Math.sqrt(lum / 0.35)];
  }
  function inHabitableZone(a, lum) {
    const [near, far] = habitableZone(lum);
    return a >= near && a <= far;
  }

  // Same families NASA uses, split by heat so that each gets a fitting look.
  function kindOf(p) {
    if (p.radius < 1.7) return p.temp > 1000 ? 'lava' : p.temp > 330 ? 'desert' : p.temp > 200 ? 'temperate' : 'ice';
    if (p.radius < 3) return p.temp > 900 ? 'lava' : 'super';
    if (p.radius < 7) return 'neptune';
    return p.temp > 900 ? 'hotgiant' : 'giant';
  }
  const KIND_NAMES = {
    lava: 'Scorched world', desert: 'Hot rocky world', temperate: 'Temperate rocky world', ice: 'Frozen rocky world',
    super: 'Super-Earth or mini-Neptune', neptune: 'Neptune-like planet', giant: 'Gas giant', hotgiant: 'Hot Jupiter',
  };

  // ---- fitting a system on screen: orbits are squeezed, order and shape kept ----
  const INNER = 15, OUTER = 100;
  const orbitScale = (amax) => (a) => INNER + (OUTER - INNER) * Math.sqrt(a / amax);
  const starSize = (radius) => Math.max(2, Math.min(9, 5 * Math.pow(radius, 0.4)));
  const planetSize = (radius) => Math.max(0.35, Math.min(2.4, 0.55 * Math.pow(radius, 0.55)));

  // ---- text ----
  function round(n) {
    if (n >= 1000) return Math.round(n).toLocaleString('en');
    if (n >= 100) return String(Math.round(n));
    if (n >= 10) return String(Math.round(n * 10) / 10);
    return String(Number(n.toPrecision(2)));
  }
  function distanceText(pc) {
    const ly = pc * LY;
    return ly >= 1e6 ? `${round(ly / 1e6)} million light years` : `${round(ly)} light years`;
  }
  function periodText(days) {
    if (days < 2) return `${round(days * 24)} hours`;
    if (days < 730) return `${round(days)} days`;
    return `${round(days / 365.25)} years`;
  }
  const celsius = (k) => `${Math.round(k - 273.15).toLocaleString('en')} °C`;

  const api = {
    LY, CENTRE, KIND_NAMES, INNER, OUTER, fromEquatorial, fromRaDec, fromGalactic, starColor, colorToKelvin, starType,
    guessRadius, readSystem, habitableZone, inHabitableZone, kindOf, orbitScale, starSize, planetSize,
    round, distanceText, periodText, celsius,
  };
  if (typeof module !== 'undefined') module.exports = api; else root.Astro = api;
})(this);
