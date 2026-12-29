// The night sky: real constellations to play, and the scenery around them.
(function (root) {
  // Right ascension (hours) and declination (degrees) of each star, J2000.
  // `lines` are the strings; `extra` stars are shown but carry no string end.
  const CONSTELLATIONS = [
    {
      name: 'Orion',
      stars: {
        Betelgeuse: [5.919, 7.41], Bellatrix: [5.419, 6.35], Meissa: [5.585, 9.93], Mintaka: [5.533, -0.30],
        Alnilam: [5.604, -1.20], Alnitak: [5.679, -1.94], Saiph: [5.796, -9.67], Rigel: [5.242, -8.20],
      },
      lines: ['Meissa-Betelgeuse', 'Meissa-Bellatrix', 'Betelgeuse-Bellatrix', 'Betelgeuse-Alnitak', 'Bellatrix-Mintaka',
        'Alnitak-Mintaka', 'Alnitak-Saiph', 'Mintaka-Rigel', 'Saiph-Rigel'],
      extra: ['Alnilam'],
    },
    {
      name: 'Big Dipper',
      stars: {
        Dubhe: [11.062, 61.75], Merak: [11.031, 56.38], Phecda: [11.897, 53.69], Megrez: [12.257, 57.03],
        Alioth: [12.900, 55.96], Mizar: [13.399, 54.93], Alkaid: [13.792, 49.31],
      },
      lines: ['Dubhe-Merak', 'Merak-Phecda', 'Phecda-Megrez', 'Megrez-Dubhe', 'Megrez-Alioth', 'Alioth-Mizar', 'Mizar-Alkaid'],
    },
    {
      name: 'Cassiopeia',
      stars: {
        Caph: [0.153, 59.15], Schedar: [0.675, 56.54], Navi: [0.945, 60.72], Ruchbah: [1.430, 60.24], Segin: [1.907, 63.67],
      },
      lines: ['Caph-Schedar', 'Schedar-Navi', 'Navi-Ruchbah', 'Ruchbah-Segin'],
    },
    {
      name: 'Cygnus',
      stars: {
        Deneb: [20.690, 45.28], Sadr: [20.370, 40.26], Albireo: [19.512, 27.96], Aljanah: [20.770, 33.97], Fawaris: [19.750, 45.13],
      },
      lines: ['Deneb-Sadr', 'Sadr-Albireo', 'Aljanah-Sadr', 'Sadr-Fawaris'],
    },
  ];

  // Project a constellation as seen from Earth (north up, east left) and fit it
  // into a box, keeping its true shape. Returns string ends and extra stars.
  function chart(c, box) {
    const rad = Math.PI / 180;
    const list = Object.entries(c.stars).map(([name, [ra, dec]]) => ({ name, a: ra * 15 * rad, d: dec * rad }));
    const mid = (k) => list.reduce((sum, s) => sum + s[k], 0) / list.length;
    const a0 = mid('a'), d0 = mid('d');
    for (const s of list) { // stereographic projection
      const k = 2 / (1 + Math.sin(d0) * Math.sin(s.d) + Math.cos(d0) * Math.cos(s.d) * Math.cos(s.a - a0));
      s.x = -k * Math.cos(s.d) * Math.sin(s.a - a0);
      s.y = -k * (Math.cos(d0) * Math.sin(s.d) - Math.sin(d0) * Math.cos(s.d) * Math.cos(s.a - a0));
    }
    const xs = list.map((s) => s.x), ys = list.map((s) => s.y);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    const scale = Math.min(box.w / w, box.h / h);
    const at = {};
    for (const s of list) {
      at[s.name] = {
        x: box.x + (box.w - w * scale) / 2 + (s.x - x0) * scale,
        y: box.y + (box.h - h * scale) / 2 + (s.y - y0) * scale,
      };
    }
    return {
      lines: c.lines.map((l) => l.split('-').map((n) => at[n])),
      extra: (c.extra || []).map((n) => at[n]),
    };
  }

  // Scenery. Positions are fractions of the canvas, so it fills any window.
  class Sky {
    constructor() {
      this.stars = Array.from({ length: 190 }, () => ({
        x: Math.random(), y: Math.random(), r: 0.4 + Math.random() ** 3 * 1.6,
        p: Math.random() * 6.28, s: 0.6 + Math.random() * 2, hue: Math.random() < 0.25 ? '#ffd9b0' : Math.random() < 0.4 ? '#b9d0ff' : '#fff',
      }));
      this.meteors = [];
      this.nextMeteor = 3000;
      this.lastMeteor = 0;
    }

    meteor(now) {
      if (now - this.lastMeteor < 500) return;
      this.lastMeteor = now;
      this.meteors.push({ x: Math.random() * 0.8 + 0.15, y: Math.random() * 0.3, t: now, a: 2.5 + Math.random() * 0.35 });
    }

    // `over` is true when there is a camera picture underneath: lighter scenery then.
    draw(g, w, h, dpr, now, over, calm) {
      const night = g.createLinearGradient(0, 0, 0, h);
      const [top, middle] = over ? ['rgb(9 14 46 / .62)', 'rgb(9 14 46 / .1)'] : ['#0a1033', '#121b4a'];
      night.addColorStop(0, top);
      night.addColorStop(0.55, middle);
      night.addColorStop(1, over ? 'rgb(9 14 46 / .5)' : '#080b1f');
      g.fillStyle = night;
      g.fillRect(0, 0, w, h);

      for (const s of this.stars) {
        g.globalAlpha = (calm ? 0.8 : 0.55 + 0.45 * Math.sin(now / 1000 * s.s + s.p)) * (over ? 0.85 : 1);
        g.fillStyle = s.hue;
        g.beginPath();
        g.arc(s.x * w, s.y * h, s.r * dpr, 0, 6.29);
        g.fill();
      }
      g.globalAlpha = 1;
      this.planet(g, w - 74 * dpr, 78 * dpr + (calm ? 0 : Math.sin(now / 2600) * 5 * dpr), 25 * dpr);

      if (calm) return;
      if (now > this.nextMeteor) { this.meteor(now); this.nextMeteor = now + 5000 + Math.random() * 7000; }
      this.meteors = this.meteors.filter((m) => now - m.t < 900);
      for (const m of this.meteors) {
        const t = (now - m.t) / 900, d = t * w * 0.35, tail = w * 0.11 * Math.sin(Math.PI * t);
        const x = m.x * w + Math.cos(m.a) * d, y = m.y * h + Math.sin(m.a) * d;
        const x2 = x - Math.cos(m.a) * tail, y2 = y - Math.sin(m.a) * tail;
        const glow = g.createLinearGradient(x, y, x2, y2);
        glow.addColorStop(0, `rgb(255 255 255 / ${1 - t})`);
        glow.addColorStop(1, 'rgb(160 190 255 / 0)');
        g.strokeStyle = glow;
        g.lineWidth = 2.4 * dpr;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x2, y2);
        g.stroke();
      }
    }

    planet(g, x, y, r) {
      const ring = (from, to) => {
        for (const [k, width, c] of [[1.95, 0.2, '#e9c48a'], [1.62, 0.26, '#b98f5f']]) {
          g.strokeStyle = c;
          g.lineWidth = r * width;
          g.beginPath();
          g.ellipse(0, 0, r * k, r * k * 0.3, 0, from, to);
          g.stroke();
        }
      };
      g.save();
      g.translate(x, y);
      g.rotate(-0.38);
      g.lineCap = 'butt';
      ring(Math.PI, Math.PI * 2);
      const body = g.createLinearGradient(-r, -r, r * 0.8, r);
      body.addColorStop(0, '#ffe9bd');
      body.addColorStop(0.55, '#e0a45c');
      body.addColorStop(1, '#6e4030');
      g.fillStyle = body;
      g.beginPath();
      g.arc(0, 0, r, 0, 6.29);
      g.fill();
      ring(0, Math.PI);
      g.restore();
    }
  }

  // A small rocket pointing right, used to mark the position in the loop.
  function rocket(g, x, y, s, burn) {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    g.fillStyle = '#ffb02e';
    g.beginPath(); g.moveTo(-9, -3); g.lineTo(-14 - burn * 6, 0); g.lineTo(-9, 3); g.fill();
    g.fillStyle = '#d83a2a';
    g.beginPath(); g.moveTo(-3, -4); g.lineTo(-10, -9); g.lineTo(-9, 0); g.lineTo(-10, 9); g.lineTo(-3, 4); g.fill();
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(-9, -4); g.quadraticCurveTo(6, -7, 13, 0); g.quadraticCurveTo(6, 7, -9, 4); g.fill();
    g.fillStyle = '#1c418c';
    g.beginPath(); g.arc(3, 0, 2.2, 0, 6.29); g.fill();
    g.restore();
  }

  // A star with four long points.
  function flare(g, x, y, r) {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, d = i % 2 ? r * 0.2 : r;
      g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    g.fill();
  }

  const api = { CONSTELLATIONS, chart, Sky, rocket, flare };
  if (typeof module !== 'undefined') module.exports = api; else root.Space = api;
})(this);
