// The app: camera flights, input, labels, search and panels.
(() => {
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = $('space'), top = $('labels'), pen = top.getContext('2d');
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);
  const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const gap3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const make = (tag, props = {}, ...kids) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...kids.filter((k) => k != null));
    return el;
  };

  // ---------------------------------------------------------------- the worlds
  const systems = PLANET_DATA.systems.map((row) => Astro.readSystem(row, PLANET_DATA.methods));
  $('count').textContent = `${PLANET_DATA.planets.toLocaleString('en')} real planets around other stars, ${STAR_DATA.count.toLocaleString('en')} real stars, one galaxy.`;
  const sun = {
    name: 'Solar System', solar: true, pos: [0, 0, 0], dist: 0,
    star: { name: 'Sun', teff: 5772, radius: 1, mass: 1, lum: 1, known: { teff: true, radius: true, mass: true } },
    planets: SOLAR.map((p) => ({ ...p, star: 'Sun', dwarf: p.name === 'Pluto', habitable: p.name === 'Earth', known: { a: true, period: true, radius: true, temp: true } })),
  };
  const stories = new Map(STORIES.flatMap(([names, text]) => names.map((n) => [n, text])));

  let renderer;
  try {
    THREE.ColorManagement.enabled = false;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    console.error(e);
    $('enter').textContent = 'Could not start';
    $('status').className = 'bad';
    $('status').textContent = 'This browser cannot show 3D graphics. Try a recent Chrome, Edge, Safari or Firefox.';
    return;
  }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.autoClear = false;
  renderer.setClearColor(0x050817);

  const small = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
  const milky = MilkyWay.create(THREE, { detail: small ? 70000 : 150000, systems });
  const earthMap = new THREE.TextureLoader().load(EARTH_MAP);
  earthMap.anisotropy = 4;

  // Famous stars become places you can visit. If a catalogue star is also a planet
  // host, both names lead to the same system.
  const named = milky.namedStars.map((s) => {
    const host = systems.find((h) => gap3(h.pos, s.pos) < 0.012 * s.pos.reduce((q, v) => q + Math.abs(v), 0.5));
    if (host) { host.alias = s.name; host.abs = s.abs; return { name: s.name, pos: host.pos, abs: s.abs, sys: host }; }
    const lum = s.lum || 1, k = s.kelvin;
    return {
      name: s.name, pos: s.pos, abs: s.abs, sys: {
        name: s.name, pos: s.pos, dist: Math.hypot(...s.pos), planets: [],
        star: { name: s.name, teff: k, lum, radius: Math.sqrt(lum) * (5772 / k) ** 2, mass: null, known: { teff: true, radius: false } },
      },
    };
  });
  const systemTitle = (s) => (s.alias && s.alias !== s.name ? s.alias : s.name);

  // ---------------------------------------------------------------- the camera
  // In "space" distances are parsecs; inside a system they are screen units. The two
  // views meet where a star is a point: SPACE_MIN parsecs is the same as SYSTEM_MAX units.
  const FOV = 46, HALF = Math.tan((FOV / 2) * Math.PI / 180), SPACE_MIN = 0.05, SYSTEM_MAX = 4200, SPACE_MAX = 170000;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 3e6), inside = new THREE.PerspectiveCamera(FOV, 1, 0.05, 30000);
  const cam = { yaw: 2.45, pitch: 0.62, dist: 34000, want: 34000, rate: 6, vx: 0, vy: 0, toYaw: null, toPitch: null, target: [Astro.CENTRE, 0, 0] };
  let W = 1, H = 1, dpr = 1, quality = 1, shift = { x: 0, y: 0 };
  let focus = { type: 'free' };               // what zooming in leads to: a system, a place, or open space
  let aim = null;                             // the point we are flying towards: { pos, lock, x, y, time }
  const did = { turn: 0, fly: 0, move: 0, visit: 0 }; // for the practice tasks
  let room = null;                            // the SystemView we are inside, if any
  let world = -1;                             // index of the planet in focus, -1 for the star
  let slide = { from: new THREE.Vector3(), t: 1 };
  const eye = new THREE.Vector3();
  let queue = [];                             // the legs of a flight
  let idleSince = 0;

  const CENTRE = [Astro.CENTRE, 0, 0], FREE_MIN = 110; // open space: the closest we go when nothing known is near
  const minSpace = () => (focus.type === 'place' ? focus.place.size * 0.9 : focus.type === 'system' ? SPACE_MIN : FREE_MIN);
  const portrait = () => Math.max(1, 1.12 * H / W);
  const systemFit = () => (room.sys.planets.length ? room.radius * 2.35 : room.starRadius * 6) * portrait();
  const planetFit = (o) => o.size * (o.planet.rings ? 8.5 : 5.4) * portrait();

  function enterRoom(sys) {
    leaveRoom();
    room = SystemView.create(THREE, sys, { earthMap });
    world = -1;
    slide.t = 1;
    eye.set(0, 0, 0);
    cam.dist = cam.want = SYSTEM_MAX;
  }
  function leaveRoom() {
    if (room) room.dispose();
    room = null;
    world = -1;
  }

  function lookAtWorld(i) { // inside a system: glide to a planet, or to the star with -1
    slide = { from: eye.clone(), t: 0 };
    cam.sunny = false;
    world = i;
    cam.rate = 2.4;
    if (i < 0) { cam.want = systemFit(); cam.toPitch = 0.5; cam.toYaw = null; } else {
      const o = room.bodies[i];
      cam.want = planetFit(o);
      cam.sunny = true;
      cam.toPitch = 0.2;
    }
    showPanel();
  }

  // Fly anywhere: back out, cross over, and dive in. Legs run one after another.
  // dest: 'galaxy', 'stars', { place }, { sys, planet } or { pos, dist } for open space.
  function go(dest) {
    let next = { type: 'free' }, dist, planet = -1, t1;
    if (dest === 'galaxy') { t1 = CENTRE; dist = 40000 * (portrait() ** 0.8); }
    else if (dest === 'stars') { t1 = sun.pos; dist = 42; }
    else if (dest.pos) { t1 = dest.pos; dist = dest.dist; }
    else if (dest.place) { next = { type: 'place', place: dest.place }; t1 = dest.place.pos; dist = dest.place.size * (dest.place.shape === 'hole' ? 4 : 3) * portrait(); }
    else { next = { type: 'system', sys: dest.sys }; t1 = dest.sys.pos; planet = dest.planet ?? -1; }
    aim = null;
    idleSince = performance.now();
    cam.vx = cam.vy = 0;

    if (room && dest.sys === room.sys && !queue.length) { lookAtWorld(planet); sound?.tick(); return; }
    queue = [];
    let time = 0;
    if (room) {
      const d0 = cam.dist, from = eye.clone();
      queue.push({ time: 1.1, step: (t) => { cam.dist = d0 * Math.pow(SYSTEM_MAX / d0, ease(t)); eye.copy(from).multiplyScalar(1 - ease(t)); world = -1; slide.t = 1; },
        done: () => { cam.target = [...room.sys.pos]; leaveRoom(); cam.dist = SPACE_MIN; } });
      time += 1.1;
    }
    const d1 = dist ?? SPACE_MIN, start = room ? { target: room.sys.pos, dist: SPACE_MIN } : { target: cam.target, dist: cam.dist };
    const t0 = [...start.target], d0 = start.dist;
    focus = next;
    const far = gap3(t0, t1);
    // Rise until the whole trip fits in view, then come down.
    const bump = Math.max(0, Math.log(far * 0.7 + 1e-9) - Math.log(Math.sqrt(d0 * d1)));
    const distAt = (s) => Math.exp(Math.log(d0) + (Math.log(d1) - Math.log(d0)) * s + bump * 4 * s * (1 - s));
    // Move sideways in step with the height, so that the speed looks steady.
    const path = [0];
    for (let i = 1; i <= 64; i++) path.push(path[i - 1] + distAt((i - 0.5) / 64));
    const along = (s) => { const x = s * 64, i = Math.min(63, Math.floor(x)); return (path[i] + (path[i + 1] - path[i]) * (x - i)) / path[64]; };
    const legs = Math.abs(Math.log(d1 / d0)) + 2 * bump, cross = far + legs < 0.01 ? 0.01 : clamp(1.2 + legs * 0.27, 1.6, 6);
    queue.push({ time: cross, step: (t) => { const s = ease(t); cam.dist = cam.want = distAt(s); cam.target = lerp3(t0, t1, along(s)); }, done: () => { if (dest.sys) { enterRoom(dest.sys); lookAtWorld(planet); } } });
    time += cross;
    if (dest === 'galaxy') { cam.toPitch = 0.75; } else if (dest === 'stars') cam.toPitch = 0.35; else if (dest.place?.shape === 'hole') cam.toPitch = 0.12;
    sound?.travel(Math.max(1.4, time + (dest.sys ? 1.2 : 0)));
    showPanel();
  }

  // Zooming heads for whatever is at `at` on the screen: a star, a named place, or that
  // spot in the galaxy. Without `at` it heads for the middle.
  function zoom(factor, at) {
    if (queue.length) return;
    idleSince = performance.now();
    did.fly -= Math.log(factor);
    if (room) {
      if (factor < 1 && world < 0 && at) {
        const hit = pick(at.x, at.y, 26);
        if (hit?.go.planet >= 0) return lookAtWorld(hit.go.planet);
      }
      cam.rate = 9;
      cam.want = Math.max(world >= 0 ? room.bodies[world].size * 1.5 : room.starRadius * 1.5, cam.want * factor);
      if (world >= 0 && factor > 1 && cam.want > systemFit() * 0.6) return lookAtWorld(-1);
      if (cam.want > SYSTEM_MAX) { cam.target = [...room.sys.pos]; leaveRoom(); cam.dist = SPACE_MIN; cam.want = SPACE_MIN * 2.5; cam.rate = 4; }
      return;
    }
    cam.rate = 9;
    if (factor < 1) aimAt(at || middle());
    cam.want = Math.min(SPACE_MAX, cam.want * factor);
    if (cam.want >= minSpace()) return;
    if (focus.type === 'system' && cam.dist < SPACE_MIN * 1.6 && gap3(cam.target, focus.sys.pos) < SPACE_MIN) { enterRoom(focus.sys); cam.want = systemFit(); cam.rate = 1.8; } else cam.want = minSpace();
  }
  const middle = () => ({ x: W / 2 - shift.x, y: H / 2 - shift.y });

  function aimAt(at) {
    const now = performance.now();
    // One long gesture keeps its goal, even if the hand trembles.
    if (aim?.lock && now - aim.time < 700 && Math.hypot(at.x - aim.x, at.y - aim.y) < 40) { aim.time = now; return; }
    const hit = pick(at.x, at.y, cam.dist > 12000 ? 14 : 26);
    let goal = hit && (hit.go.sys || hit.go.place) ? hit.go : null;
    if (!goal && cam.dist < 170) goal = nearestTo(at); // close in, there is always a star to head for, if we know one here
    focus = goal?.sys ? { type: 'system', sys: goal.sys } : goal ? { type: 'place', place: goal.place } : { type: 'free' };
    aim = { pos: goal ? (goal.sys || goal.place).pos : under(at.x, at.y), lock: !!goal, ...at, time: now };
  }
  function nearestTo(at) {
    let best = null, bestD = H * 0.6;
    const reach = Math.max(cam.dist * 1.6, 1);
    const consider = (pos, goal) => {
      if (gap3(pos, cam.target) > reach) return;
      const p = project(camera, ...pos), d = p ? Math.hypot(p.x - at.x, p.y - at.y) : Infinity;
      if (d < bestD) { bestD = d; best = goal; }
    };
    consider(sun.pos, { sys: sun });
    for (const h of systems) consider(h.pos, { sys: h });
    for (const n of named) consider(n.pos, { sys: n.sys });
    for (const place of PLACES) consider(place.pos, { place });
    return best;
  }
  // The spot in the galaxy under a point of the screen: on the disc from afar, else at the depth we look at.
  function under(x, y, flat = cam.dist > 400) {
    const e = camera.matrixWorld.elements, sx = (x + shift.x - W / 2) / (H / 2) * HALF, sy = -(y + shift.y - H / 2) / (H / 2) * HALF;
    const from = camera.position.toArray(), dir = [0, 1, 2].map((i) => e[i] * sx + e[4 + i] * sy - e[8 + i]);
    let t = -from[1] / dir[1];
    if (!flat || !(t > 0 && t < cam.dist * 3)) t = cam.dist;
    return inGalaxy(from.map((v, i) => v + dir[i] * t));
  }
  function inGalaxy(p) { // keep the traveller within sight of the Milky Way
    const r = gap3(p, CENTRE), most = 22000;
    return r > most && cam.dist < 60000 && focus.type === 'free' ? lerp3(CENTRE, p, most / r) : p;
  }
  // Slide sideways, as if holding the galaxy at one point of the screen and pulling it to another.
  function move(x0, y0, x1, y1) {
    idleSince = performance.now();
    did.move += Math.hypot(x1 - x0, y1 - y0);
    if (queue.length) return;
    if (room) return turn((x1 - x0) * 1.4 / H, (y1 - y0) * 1.4 / H);
    const a = under(x0, y0), b = under(x1, y1), far = gap3(a, b), most = cam.dist * 3 * Math.hypot(x1 - x0, y1 - y0) / H;
    const k = far > most ? most / far : 1; // near the horizon a pixel is a very long way
    cam.target = inGalaxy(cam.target.map((v, i) => v + (a[i] - b[i]) * k));
    focus = { type: 'free' };
    aim = null;
  }
  // As the distance changes, the view slides: in towards the goal, out towards the whole galaxy.
  function slideTarget(before, after) {
    if (after < before && aim) cam.target = lerp3(cam.target, aim.pos, Math.min(1, (1 - after / before) * (aim.lock ? 1.8 : 1)));
    else if (after > before) {
      const a = smooth(6000, 30000, before), b = smooth(6000, 30000, after);
      cam.target = lerp3(cam.target, CENTRE, a > 0.99 ? 1 - before / after : (b - a) / (1 - a));
    }
  }
  function turn(dx, dy) { // radians
    idleSince = performance.now();
    cam.toYaw = cam.toPitch = null;
    cam.sunny = false;
    did.turn += Math.hypot(dx, dy);
    cam.yaw -= dx;
    cam.pitch = clamp(cam.pitch + dy, -1.5, 1.5);
  }

  // ---------------------------------------------------------------- picking
  const point = new THREE.Vector3();
  function project(cameraUsed, x, y, z) { // to CSS pixels, or null when behind
    point.set(x, y, z).applyMatrix4(cameraUsed.matrixWorldInverse);
    const depth = -point.z;
    if (depth <= 0) return null;
    point.applyMatrix4(cameraUsed.projectionMatrix);
    return { x: (point.x + 1) * W / 2, y: (1 - point.y) * H / 2, depth };
  }
  let tags = []; // labels drawn in the last frame, as click targets

  function pick(x, y, reach = 18) {
    for (const t of tags) if (t.go && x > t.x0 - 4 && x < t.x1 + 4 && y > t.y0 - 5 && y < t.y1 + 5) return t;
    let best = null, bestD = reach;
    const consider = (p, r, item) => { const d = Math.hypot(p.x - x, p.y - y) - r; if (d < bestD) { bestD = d; best = item; } };
    if (room) {
      const px = H / 2 / HALF;
      room.bodies.forEach((o, i) => {
        const g = o.group.position, p = project(inside, g.x, g.y, g.z);
        if (p) consider(p, o.size * o.shown * px / p.depth, { go: { sys: room.sys, planet: i }, text: o.planet.name });
      });
      const p = project(inside, 0, 0, 0);
      if (p && !best) consider(p, room.starRadius * px / p.depth, { go: { sys: room.sys }, text: room.sys.star.name });
      return best;
    }
    for (const place of PLACES) {
      const p = project(camera, ...place.pos);
      if (p) consider(p, Math.min(60, place.size * 0.4 * H / 2 / HALF / p.depth), { go: { place }, text: place.name });
    }
    const s = project(camera, 0, 0, 0);
    if (s) consider(s, 1, { go: { sys: sun }, text: 'The Sun and us' });
    if (cam.dist < 12000) {
      for (const h of systems) {
        const p = project(camera, ...h.pos);
        if (p) consider(p, 2, { go: { sys: h }, text: `${systemTitle(h)}, ${h.planets.length} planet${h.planets.length > 1 ? 's' : ''}` });
      }
      if (cam.dist < 900) for (const n of named) { const p = project(camera, ...n.pos); if (p) consider(p, 1, { go: { sys: n.sys }, text: n.name }); }
    }
    return best;
  }

  // ---------------------------------------------------------------- mouse and touch
  const pointers = new Map();
  let hover = null, dragged = 0, pinch = null, sliding = false, lastTap = { time: 0 };
  top.addEventListener('pointerdown', (e) => {
    top.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragged = pointers.size > 1 ? 99 : 0;
    cam.vx = cam.vy = 0;
    pinch = null;
    sliding = e.button === 2 || e.button === 1 || e.shiftKey;
    if (e.button === 1) e.preventDefault();
    document.activeElement?.blur();
    closeResults();
  });
  top.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse') hover = { x: e.clientX, y: e.clientY, fresh: true }; return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    dragged += Math.hypot(dx, dy);
    if (pointers.size === 1 && sliding) move(p.x - dx, p.y - dy, p.x, p.y);
    else if (pointers.size === 1) {
      const k = 4.2 / H;
      turn(dx * k, dy * k);
      cam.vx = dx * k * 30;
      cam.vy = dy * k * 30;
    } else {
      const [a, b] = [...pointers.values()], now = { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (pinch) {
        if (Math.hypot(now.x - pinch.x, now.y - pinch.y) > 0.5) move(pinch.x, pinch.y, now.x, now.y);
        zoom((pinch.d / now.d) ** 1.6, now);
      }
      pinch = now;
    }
  });
  const lift = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    pinch = null;
    if (e.type !== 'pointerup' || dragged >= 7 || e.button > 0) return;
    cam.vx = cam.vy = 0;
    const at = { x: e.clientX, y: e.clientY, time: performance.now() }, hit = (e.pointerType === 'mouse' && hover?.hit && Math.hypot(hover.x - at.x, hover.y - at.y) < 3 && hover.hit) || pick(at.x, at.y, e.pointerType === 'mouse' ? 18 : 24);
    if (hit) choose(hit);
    else if (at.time - lastTap.time < 420 && Math.hypot(at.x - lastTap.x, at.y - lastTap.y) < 30) leap(at);
    lastTap = at;
  };
  top.addEventListener('pointerup', lift);
  top.addEventListener('pointercancel', lift);
  top.addEventListener('contextmenu', (e) => e.preventDefault());
  top.addEventListener('pointerleave', () => { hover = null; });
  top.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * (e.ctrlKey ? 0.012 : 0.0028)), { x: e.clientX, y: e.clientY });
  }, { passive: false });
  function choose(hit) { if (hit) { did.visit++; go(hit.go); } }
  function leap(at) { // double-click: fly to an empty spot
    if (room || queue.length) return;
    const near = cam.dist < 900 && nearestTo(at);
    focus = { type: 'free' };
    cam.toPitch = 0.3;
    go(near || { pos: under(at.x, at.y), dist: Math.max(FREE_MIN, cam.dist / 7) });
  }

  addEventListener('keydown', (e) => {
    if (document.body.classList.contains('start') || /INPUT/.test(e.target.tagName) || guide.isOpen || e.ctrlKey || e.metaKey || e.altKey) return;
    const turnBy = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (touring >= 0 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) tourStep(touring + (e.key === 'ArrowRight' ? 1 : -1));
    else if (turnBy) turn(...turnBy);
    else if (e.key === '+' || e.key === '=') zoom(0.7);
    else if (e.key === '-') zoom(1.4);
    else if (e.key === '?' || e.key === 'h') guide.open();
    else if (e.key === '/') { e.preventDefault(); $('search').focus(); }
    else if (e.key === 'Escape') { if (touring >= 0) endTour(); else if (room && world >= 0) lookAtWorld(-1); else go('galaxy'); }
  });

  // ---------------------------------------------------------------- panel
  const row = (dl, name, value) => value && dl.append(make('dt', { textContent: name }), make('dd', { textContent: value }));
  const about = (known, text) => (known ? text : `about ${text}`);
  function swatch(p, size) {
    const look = p.look || SystemView.lookOf(p), i = make('i');
    i.style.setProperty('--c', look.type === 2 ? look.c : look.type === 4 ? '#7fb4e8' : look.c);
    i.style.setProperty('--b', look.type === 4 ? '#1f5a94' : look.b);
    i.style.setProperty('--s', `${size}px`);
    return i;
  }
  function showPanel() {
    const box = $('panel'), sys = room ? room.sys : focus.type === 'system' && queue.length ? focus.sys : null;
    box.replaceChildren();
    const close = make('button', { className: 'close', textContent: '×', ariaLabel: 'Close', onclick: () => { box.hidden = true; } });
    if (room && world >= 0) planetPanel(box, close, room.sys, room.sys.planets[world]);
    else if (sys) systemPanel(box, close, sys);
    else if (nearPlace()) {
      const p = focus.place, dl = make('dl');
      row(dl, 'Distance', `about ${Number((p.dist * Astro.LY).toPrecision(3)).toLocaleString('en')} light years`);
      if (p.wide) row(dl, 'Width', `about ${Astro.round(p.wide)} light years`);
      box.append(close, make('h2', { textContent: p.name }), make('p', { className: 'kind', textContent: p.kind }), make('p', { textContent: p.text }), dl);
    } else if (inTheOpen()) openPanel(box, close);
    else { box.hidden = true; markDock(); return; }
    box.hidden = false;
    box.scrollTop = 0;
    markDock();
  }
  const nearPlace = () => focus.type === 'place' && (queue.length > 0 || cam.want < focus.place.size * 14 * portrait());
  const inTheOpen = () => !room && !queue.length && focus.type === 'free' && cam.want < FREE_MIN * 1.6 && gap3(cam.target, sun.pos) > 250;
  function openPanel(box, close) { // honest about how little of the galaxy is explored
    const here = cam.target, dl = make('dl'), list = make('div', { className: 'worlds' });
    row(dl, 'From Earth', `about ${Number((gap3(here, sun.pos) * Astro.LY).toPrecision(2)).toLocaleString('en')} light years`);
    box.append(close, make('h2', { textContent: 'Unexplored space' }), make('p', { className: 'kind', textContent: MilkyWay.regionOf(here) }),
      make('p', { textContent: `Nobody has found a planet right here yet. The galaxy has at least 100 billion stars, and we know planets around only ${systems.length.toLocaleString('en')} of them.` }), dl, make('p', { textContent: 'The nearest known planets:' }));
    for (const [far, h] of systems.map((h) => [gap3(h.pos, here), h]).sort((a, b) => a[0] - b[0]).slice(0, 4)) {
      list.append(make('button', { className: 'tall', onclick: () => go({ sys: h }) }, make('span', { textContent: systemTitle(h) }), make('small', { textContent: `${Number((far * Astro.LY).toPrecision(2)).toLocaleString('en')} light years away` })));
    }
    box.append(list);
  }
  function systemPanel(box, close, sys) {
    const s = sys.star, dl = make('dl'), n = sys.planets.length;
    box.append(close, make('h2', { textContent: systemTitle(sys) }), make('p', { className: 'kind', textContent: sys.solar ? 'The Sun, its planets, and Pluto' : s.two ? `Two stars. The larger one: ${Astro.starType(s.teff).toLowerCase()}` : Astro.starType(s.teff) }));
    if (sys.solar) box.append(make('p', { textContent: 'Our home system, 4.6 billion years old. Light needs 8 minutes from the Sun to Earth, and about 4 hours to Neptune.' }));
    else {
      row(dl, 'Distance', Astro.distanceText(sys.dist));
      if (sys.alias && sys.alias !== sys.name) row(dl, 'Also called', sys.name);
    }
    row(dl, sys.solar ? 'Sun surface' : 'Surface', about(s.known.teff, Astro.celsius(s.teff)));
    if (!sys.solar) row(dl, 'Width', about(s.known.radius, `${Astro.round(s.radius)} × the Sun`));
    box.append(dl);
    if (!n) { box.append(make('p', { textContent: 'No planets are known here yet. That does not mean there are none.' })); return; }
    const list = make('div', { className: 'worlds' });
    sys.planets.forEach((p, i) => list.append(make('button', { onclick: () => go({ sys, planet: i }) },
      swatch(p, clamp(5 + Math.sqrt(p.radius) * 5, 6, 23)), make('span', { textContent: p.name }), p.habitable ? make('small', { className: 'zone', textContent: 'habitable zone' }) : null)));
    box.append(list);
    if (!sys.solar && sys.planets.some((p) => p.habitable)) box.append(make('p', {}, make('small', { textContent: 'In the habitable zone, shown in green, water could stay liquid on a rocky planet with the right air.' })));
  }
  function planetPanel(box, close, sys, p) {
    const dl = make('dl'), exo = !sys.solar;
    const kind = exo ? Astro.KIND_NAMES[p.kind] : p.dwarf ? 'Dwarf planet' : p.radius > 6 ? 'Gas giant' : p.radius > 3 ? 'Ice giant' : 'Rocky planet';
    box.append(close, make('h2', { textContent: p.name }), make('p', { className: 'kind', textContent: kind + (exo && p.habitable ? ', in the habitable zone' : '') }));
    const n = sys.planets.length, i = sys.planets.indexOf(p), step = (k) => go({ sys, planet: (i + k + n) % n });
    box.append(make('div', { className: 'row' }, n > 1 ? make('button', { textContent: 'Previous', onclick: () => step(-1) }) : null,
      n > 1 ? make('button', { textContent: 'Next', onclick: () => step(1) }) : null, make('button', { textContent: 'All planets', onclick: () => go({ sys }) })));
    const story = p.text || stories.get(p.name);
    if (story) box.append(make('p', { textContent: story }));
    if (p.name !== 'Earth') {
      const big = Math.max(1, p.radius), unit = 66 / big, compare = make('div', { className: 'compare' });
      for (const [name, r, q] of [['Earth', 1, sun.planets[2]], [p.name, p.radius, p]]) {
        const ball = swatch(q, 0);
        ball.style.width = ball.style.height = `${Math.max(3, r * unit)}px`;
        compare.append(make('div', {}, ball, make('span', { textContent: name })));
      }
      box.append(compare);
      row(dl, 'Width', about(p.known.radius, `${Astro.round(p.radius)} × Earth`));
    }
    else row(dl, 'Width', '12,742 km');
    if (p.mass && p.name !== 'Earth') row(dl, 'Mass', `${Astro.round(p.mass)} × Earth`);
    row(dl, 'One year', about(p.known.period, Astro.periodText(p.period)));
    row(dl, 'Temperature', about(p.known.temp, Astro.celsius(p.temp)));
    row(dl, 'From its star', p.name === 'Earth' ? '150 million km' : about(p.known.a, `${Astro.round(p.a)} × Earth–Sun`));
    if (exo) {
      row(dl, 'From us', Astro.distanceText(sys.dist));
      row(dl, 'Found', [p.year, p.method && p.method !== 'Other' ? `by ${p.method.toLowerCase()}` : ''].filter(Boolean).join(' '));
    }
    box.append(dl);
    if (exo) {
      const left = new Date().getFullYear() - Math.round(sys.dist * Astro.LY);
      if (left > 1500 && sys.dist > 1) box.append(make('p', { textContent: `The light we see from here today left around the year ${left}.` }));
      box.append(make('p', {}, make('small', { textContent: 'Nobody has seen this world up close. Its look here is a guess.' })));
    }
  }
  function markDock() {
    const here = queue.length ? '' : room ? (room.sys.solar ? 'Solar System' : '') : cam.want > 12000 ? 'galaxy' : cam.want < 400 && gap3(cam.target, sun.pos) < cam.want ? 'stars' : '';
    for (const b of document.querySelectorAll('[data-go]')) b.classList.toggle('here', b.dataset.go === here);
  }

  // ---------------------------------------------------------------- search
  const kindText = (p) => Astro.KIND_NAMES[p.kind].toLowerCase().replace('jupiter', 'Jupiter').replace('neptune', 'Neptune').replace('earth', 'Earth');
  const catalogue = [
    { name: 'Solar System', note: 'our home', dest: { sys: sun } },
    ...sun.planets.map((p, planet) => ({ name: p.name, note: 'Solar System', dest: { sys: sun, planet }, p })),
    ...PLACES.map((place) => ({ name: place.name, note: place.kind, dest: { place } })),
    ...named.map((s) => ({ name: s.name, note: `star, ${Astro.distanceText(s.sys.dist)}`, dest: { sys: s.sys } })),
    ...systems.flatMap((sys) => [
      { name: sys.name, note: `${sys.planets.length} planet${sys.planets.length > 1 ? 's' : ''}, ${Astro.distanceText(sys.dist)}`, dest: { sys }, sys },
      ...sys.planets.map((p, planet) => ({ name: p.name, note: `${kindText(p)}, ${Astro.distanceText(sys.dist)}`, dest: { sys, planet }, p, exo: sys })),
    ]),
  ];
  const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  // Catalogues shorten names, so "Proxima Centauri b" also has to find "Proxima Cen b".
  const LONG = [['KOI-351', 'Kepler-90'], ['KOI-55', 'Kepler-70'], ['Proxima Cen', 'Proxima Centauri'], ['55 Cnc', '55 Cancri'], ['51 Peg', '51 Pegasi'], ['tau Cet', 'Tau Ceti'], ['eps Eri', 'Epsilon Eridani']];
  for (const c of catalogue) {
    c.key = plain(c.name);
    const long = LONG.find(([short]) => c.name.startsWith(short));
    c.also = long && !c.name.startsWith(long[1]) ? plain(c.name.replace(long[0], long[1])) : c.key;
  }
  const find = (names) => { for (const n of [].concat(names)) { const hit = catalogue.find((c) => c.name === n); if (hit) return hit.dest; } return null; };

  const CHIPS = {
    'Places': () => catalogue.filter((c) => c.dest.place || c.dest.sys === sun && c.dest.planet == null),
    'Famous': () => STORIES.map(([names]) => catalogue.find((c) => c.exo && names.includes(c.name))).filter(Boolean),
    'Like Earth': () => catalogue.filter((c) => c.exo && c.p.habitable && c.p.radius > 0.6 && c.p.radius < 1.7).sort((a, b) => a.exo.dist - b.exo.dist),
    'Nearest': () => catalogue.filter((c) => c.sys).sort((a, b) => a.sys.dist - b.sys.dist),
    'Farthest': () => catalogue.filter((c) => c.sys).sort((a, b) => b.sys.dist - a.sys.dist),
    'Most planets': () => catalogue.filter((c) => c.sys).sort((a, b) => b.sys.planets.length - a.sys.planets.length),
    'Two suns': () => catalogue.filter((c) => c.sys?.star.two),
    'Hottest': () => catalogue.filter((c) => c.exo).sort((a, b) => b.p.temp - a.p.temp),
  };
  let chip = 'Places';
  for (const name in CHIPS) $('chips').append(make('button', { textContent: name, onclick: () => { chip = name; $('search').value = ''; showResults(); } }));
  function showResults() {
    const q = plain($('search').value);
    let hits;
    if (q) {
      hits = catalogue.filter((c) => c.key.includes(q) || c.also.includes(q)).sort((a, b) => (b.key === q || b.also === q) - (a.key === q || a.also === q) || b.key.startsWith(q) - a.key.startsWith(q) || a.key.length - b.key.length);
    } else hits = CHIPS[chip]();
    for (const b of $('chips').children) b.ariaPressed = String(!q && b.textContent === chip);
    const list = $('list');
    list.replaceChildren(...hits.slice(0, 60).map((c) => make('li', {}, make('button', { onclick: () => { closeResults(); endTour(); go(c.dest); } }, make('span', { textContent: c.name }), make('small', { textContent: c.note })))));
    if (!hits.length) list.append(make('p', { textContent: `Nothing found for "${$('search').value}". Try a name such as TRAPPIST-1.` }));
    list.scrollTop = 0;
    $('results').hidden = false;
    $('finder').classList.add('open');
  }
  function closeResults() { $('results').hidden = true; $('finder').classList.remove('open'); }
  $('search').addEventListener('input', showResults);
  $('search').addEventListener('focus', () => { $('search').value = ''; showResults(); });
  $('finder').addEventListener('keydown', (e) => {
    const items = [...$('list').querySelectorAll('button')], at = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { closeResults(); document.activeElement.blur(); }
    else if (e.key === 'Enter' && e.target === $('search')) { items[0]?.click(); $('search').blur(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[Math.min(items.length - 1, at + 1)]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (at <= 0) $('search').focus(); else items[at - 1].focus(); }
  });

  // Any distance is equally likely, so that far-off worlds get their turn too.
  $('surprise').addEventListener('click', () => {
    endTour();
    if (Math.random() < 0.2) return go({ place: PLACES[Math.floor(Math.random() * PLACES.length)] });
    const wanted = 4 * 2000 ** Math.random(), near = [...systems].sort((a, b) => Math.abs(a.dist - wanted) - Math.abs(b.dist - wanted)).slice(0, 12);
    const sys = near[Math.floor(Math.random() * near.length)];
    go({ sys, planet: Math.floor(Math.random() * sys.planets.length) });
  });

  // ---------------------------------------------------------------- tour
  let touring = -1;
  const stops = TOUR.map((s) => ({ ...s, dest: s.go === 'galaxy' || s.go === 'stars' ? s.go : find(s.go) })).filter((s) => s.dest);
  function tourStep(i) {
    if (i >= stops.length) return endTour();
    touring = clamp(i, 0, stops.length - 1);
    const s = stops[touring], box = $('tour');
    closeResults();
    guide.stop();
    box.hidden = false;
    document.body.classList.add('touring');
    box.querySelector('h2').textContent = s.title;
    box.querySelector('p').textContent = s.text;
    box.querySelector('[data-tour="-1"]').disabled = touring === 0;
    box.querySelector('[data-tour="1"]').textContent = touring === stops.length - 1 ? 'Finish' : 'Next';
    box.querySelector('[data-tour="0"]').hidden = touring === stops.length - 1;
    go(s.dest);
  }
  function endTour() { touring = -1; $('tour').hidden = true; document.body.classList.remove('touring'); }
  $('tour').addEventListener('click', (e) => {
    const k = e.target.dataset?.tour;
    if (k === '0') endTour(); else if (k) tourStep(touring + Number(k));
  });
  $('tourButton').addEventListener('click', () => (touring >= 0 ? endTour() : tourStep(0)));
  $('dock').addEventListener('click', (e) => {
    const d = e.target.dataset?.go;
    if (d) { endTour(); go(d === 'Solar System' ? { sys: sun } : d); }
  });
  $('credits').append(`Planets: ${PLANET_DATA.source}. Stars: `, make('a', { href: 'https://www.astronexus.com/projects/hyg', textContent: 'HYG database', target: '_blank', rel: 'noopener' }), ' by David Nash (CC BY-SA 4.0). Earth picture: NASA Blue Marble. Inspired by ', make('a', { href: 'https://eyes.nasa.gov/apps/exo/', textContent: 'NASA Eyes on Exoplanets', target: '_blank', rel: 'noopener' }), '. This is not a NASA product.');

  // ---------------------------------------------------------------- sound
  let sound = null;
  $('soundButton').addEventListener('click', () => {
    const on = sound.toggle();
    $('soundButton').textContent = on ? 'Sound on' : 'Sound off';
    $('soundButton').ariaPressed = String(on);
  });
  document.addEventListener('visibilitychange', () => sound?.sleep(document.hidden));

  // ---------------------------------------------------------------- hands
  const video = $('video'), tracker = new Tracker(video), reader = new Hands();
  const mini = $('hands').querySelector('canvas'), ink = mini.getContext('2d');
  let handsOn = false, cursors = [];
  const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]];
  async function startHands(say) {
    say('Allow the camera if asked. Loading the hand tracker, about 20 MB the first time.');
    try {
      await tracker.start(2);
      handsOn = true;
      $('hands').hidden = false;
      $('handsButton').ariaPressed = 'true';
      say('');
      return true;
    } catch (e) {
      console.error(e);
      say({ NotAllowedError: 'The camera is blocked. Allow it in the address bar, then try again.', NotFoundError: 'No camera found. You can still explore with the mouse.', NotReadableError: 'Another app is using the camera. Close it, then try again.' }[e.name] || e.message, true);
      return false;
    }
  }
  function stopHands() {
    handsOn = false;
    cursors = [];
    video.srcObject?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    $('hands').hidden = true;
    $('handsButton').ariaPressed = 'false';
  }
  $('handsButton').addEventListener('click', async (e) => {
    if (handsOn) return stopHands();
    e.currentTarget.disabled = true;
    await startHands((text) => hint(text, 9000));
    $('handsButton').disabled = false;
    if (handsOn) hint(HAND_HELP, 9000);
  });
  const HAND_HELP = 'Pinch and move to turn. Pinch with both hands and pull apart to fly to the spot between them. A quick pinch selects.';

  function readHands(now) {
    let found = null;
    try { found = tracker.read(now); } catch (e) { console.error(e); }
    if (!found) return;
    const ratio = video.videoHeight / video.videoWidth || 0.5625;
    const list = found.map((lm) => lm.map((p) => ({ x: 1 - p.x, y: p.y * ratio })));
    const r = reader.update(list, now);
    // The middle of the camera picture covers the whole screen, so nobody has to stretch.
    const toScreen = (p) => ({ x: ((p.x - 0.5) * 1.35 + 0.5) * W, y: ((p.y / ratio - 0.5) * 1.35 + 0.5) * H });
    cursors = r.cursors.map((c) => ({ ...toScreen(c), pinching: c.pinching }));
    if (guide.isOpen) { r.taps = []; r.mid = null; r.turn = { x: 0, y: 0 }; }
    if (r.mid) {
      const a = toScreen({ x: r.mid.x - r.turn.x, y: r.mid.y - r.turn.y }), b = toScreen(r.mid);
      // Hands never stay perfectly still: slide only when the slide is larger than the pull.
      if (Math.hypot(r.turn.x, r.turn.y) > Math.abs(Math.log(r.zoom)) * 0.12) move(a.x, a.y, b.x, b.y);
      if (r.zoom !== 1) zoom(r.zoom ** 2.4, b);
    } else if (r.turn.x || r.turn.y) { turn(r.turn.x * 5, r.turn.y * 5); cam.vx = r.turn.x * 5 * 12; cam.vy = r.turn.y * 5 * 12; }
    for (const t of r.taps) { const p = toScreen(t); choose(pick(p.x, p.y, 44)); }

    const w = mini.width, h = mini.height;
    ink.globalAlpha = 0.55;
    ink.save();
    ink.translate(w, 0);
    ink.scale(-1, 1);
    ink.drawImage(video, 0, 0, w, h);
    ink.restore();
    ink.globalAlpha = 1;
    ink.strokeStyle = '#b0ceff';
    ink.lineWidth = 1.6;
    ink.beginPath();
    for (const lm of list) for (const b of BONES) b.forEach((n, i) => ink[i ? 'lineTo' : 'moveTo'](lm[n].x * w, lm[n].y / ratio * h));
    ink.stroke();
    ink.fillStyle = '#ff5c42';
    for (const lm of list) for (const n of [4, 8]) { ink.beginPath(); ink.arc(lm[n].x * w, lm[n].y / ratio * h, 3, 0, 7); ink.fill(); }
    const text = !list.length ? 'Show your hands' : { none: 'Pinch to grab', turn: 'Turning', zoom: 'Flying' }[reader.mode];
    const p = $('hands').querySelector('p');
    if (p.textContent !== text) p.textContent = text;
  }

  // ---------------------------------------------------------------- labels
  let hintTimer = 0, nearHosts = null;
  function hint(text, ms = 6000) {
    $('hint').textContent = text;
    $('hint').hidden = !text;
    clearTimeout(hintTimer);
    if (text) hintTimer = setTimeout(() => { $('hint').hidden = true; }, ms);
  }
  function drawLabels() {
    pen.setTransform(top.width / W, 0, 0, top.height / H, 0, 0);
    pen.clearRect(0, 0, W, H);
    tags = [];
    if (document.body.classList.contains('start')) return;
    pen.textBaseline = 'middle';
    pen.lineJoin = 'round';
    const blocks = [];
    for (const id of ['panel', 'finder', 'dock', 'logo', 'tour', 'coach', 'hands', 'hint']) {
      const el = $(id);
      if (!el.hidden) { const r = el.getBoundingClientRect(); if (r.width) blocks.push({ x0: r.left, x1: r.right, y0: r.top, y1: r.bottom }); }
    }
    const put = (p, text, goTo, { color = '#dfe8ff', size = 14, away = 9, force = false, dot = false, font = 'Saira' } = {}) => {
      if (!p || p.x < -60 || p.x > W + 20 || p.y < 0 || p.y > H) return false;
      pen.font = `500 ${size}px ${font}, system-ui, sans-serif`;
      const w = pen.measureText(text).width, x0 = p.x + away + w > W - 6 ? p.x - away - w : p.x + away, box = { x0, dot: dot ? away + 7 : 0, x1: x0 + w, y0: p.y - size * 0.7, y1: p.y + size * 0.7 };
      const hits = (o) => box.x0 - box.dot < o.x1 + 6 && box.x1 > o.x0 - (o.dot || 0) - 6 && box.y0 < o.y1 + 2 && box.y1 > o.y0 - 2;
      if (!force && (tags.some(hits) || blocks.some(hits))) return false;
      if (dot) { pen.strokeStyle = color; pen.lineWidth = 1.3; pen.beginPath(); pen.arc(p.x, p.y, 6, 0, 7); pen.stroke(); }
      pen.strokeStyle = 'rgb(5 8 23 / .6)';
      pen.lineWidth = 4;
      pen.strokeText(text, box.x0, p.y);
      pen.fillStyle = color;
      pen.fillText(text, box.x0, p.y);
      tags.push({ ...box, go: goTo, text });
      return true;
    };
    if (room) {
      const far = cam.dist > SYSTEM_MAX * 0.5, px = H / 2 / HALF;
      if (far) { put(project(inside, 0, 0, 0), room.sys.solar ? 'Sun' : room.sys.star.name, { sys: room.sys }, { force: true }); }
      room.bodies.forEach((o, i) => {
        if (far) return;
        const g = o.group.position, p = project(inside, g.x, g.y, g.z);
        if (!p) return;
        const r = o.size * o.shown * px / p.depth;
        if (i === world) {
          if (r > 20) for (const m of o.moons) {
            m.mesh.getWorldPosition(point);
            const q = project(inside, point.x, point.y, point.z);
            if (q && (q.depth < p.depth || Math.hypot(q.x - p.x, q.y - p.y) > r)) put(q, m.name, null, { size: 13, color: '#b9c6ea' });
          }
          return;
        }
        const short = o.planet.name.startsWith(room.sys.name + ' ') ? o.planet.name.slice(room.sys.name.length + 1) : o.planet.name;
        put(p, short, { sys: room.sys, planet: i }, { away: r + 7, size: 15, color: o.planet.habitable ? '#9dffc4' : '#e6edff' });
      });
    } else if (!queue.length || cam.dist > 9000) {
      const d = cam.dist, home = project(camera, 0, 0, 0);
      if (d > 260) put(home, d > 9000 ? 'You are here' : 'Sun', { sys: sun }, { color: '#ff8b76', size: 15, dot: true, away: 12 });
      if (d > 14000) for (const a of milky.arms) put(project(camera, ...a.pos), a.name, null, { color: '#c3d1fa', away: 0 });
      if (d > 60) {
        for (const place of PLACES) {
          const p = project(camera, ...place.pos);
          if (!p || (d > 14000 && !place.far) || p.depth > d * 7) continue;
          put(p, place.name, { place }, { color: '#ffd9b0', dot: d > place.size * 12, away: 11 });
        }
      }
      if (d < 700 && !queue.length) {
        if (d <= 260) put(home, 'Sun', { sys: sun }, { color: '#ff8b76', size: 15, dot: true, away: 12, force: d < 20 });
        const near = [];
        for (const s of named) {
          const q = [s.pos[0] - camera.position.x, s.pos[1] - camera.position.y, s.pos[2] - camera.position.z], r = Math.hypot(...q);
          const mag = s.abs + 5 * Math.log10(r / 10);
          near.push([mag - 5 * Math.log10(Math.max(1, d / 12)), s]);
        }
        near.sort((a, b) => a[0] - b[0]);
        for (const [mag, s] of near.slice(0, 40)) if (mag < 3.2) put(project(camera, ...s.pos), s.name, { sys: s.sys }, { color: s.sys.planets.length ? '#ffab96' : '#d6e2ff' });
      }
      if (d < 420 && !queue.length) { // stars with planets around the point we look at, wherever that is
        if (frames % 15 === 0 || !nearHosts) nearHosts = systems.map((h) => [gap3(h.pos, cam.target), h]).filter(([far]) => far < d * 1.1).sort((a, b) => a[0] - b[0]).slice(0, 60);
        let n = 0;
        for (const [, h] of nearHosts) {
          if (n > 16) break;
          if (!h.alias && put(project(camera, ...h.pos), h.name, { sys: h }, { color: '#ffab96', size: 13 })) n++;
        }
      }
    }
    if (aim && !room && !queue.length && performance.now() - aim.time < 900) { // where this gesture is taking us
      const p = project(camera, ...aim.pos);
      if (p) {
        pen.strokeStyle = '#ff5c42';
        pen.lineWidth = 2;
        pen.beginPath();
        pen.arc(p.x, p.y, 15, 0, 7);
        for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { pen.moveTo(p.x + x * 11, p.y + y * 11); pen.lineTo(p.x + x * 20, p.y + y * 20); }
        pen.stroke();
        const name = focus.type === 'system' ? systemTitle(focus.sys) : focus.type === 'place' ? focus.place.name : '';
        if (name && !tags.some((t) => t.text === name)) put(p, name, null, { away: 26, size: 15, force: true });
      }
    }
    // What the pointer or a hand is over.
    const spots = [...(hover && !pointers.size ? [hover] : []), ...cursors];
    let over = null;
    for (const s of spots) {
      if (s === hover && !queue.length) {
        if (s.fresh || frames % 12 === 0) { s.hit = pick(s.x, s.y); s.fresh = false; }
      } else s.hit = queue.length || s.pinching ? null : pick(s.x, s.y, 44);
      if (s.hit && s === hover) over = s.hit;
      if (s.hit && !tags.includes(s.hit) && !tags.some((t) => t.text === s.hit.text)) {
        pen.font = '500 15px Saira, system-ui, sans-serif';
        const w = pen.measureText(s.hit.text).width, x = clamp(s.x + 16, 8, W - w - 20), y = Math.max(26, s.y - 20);
        pen.fillStyle = 'rgb(9 14 38 / .9)';
        pen.fillRect(x - 8, y - 14, w + 16, 28);
        pen.fillStyle = '#fff';
        pen.fillText(s.hit.text, x, y);
      }
    }
    top.classList.toggle('point', !!over);
    for (const c of cursors) {
      pen.strokeStyle = c.pinching ? '#ff5c42' : '#b0ceff';
      pen.lineWidth = c.pinching ? 4 : 2;
      pen.beginPath();
      pen.arc(c.x, c.y, c.pinching ? 11 : 19, 0, 7);
      pen.stroke();
    }
  }

  // ---------------------------------------------------------------- every frame
  function resize() {
    W = innerWidth;
    H = innerHeight;
    dpr = Math.min(devicePixelRatio || 1, 2) * quality;
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    const sharp = Math.min(devicePixelRatio || 1, 2);
    top.width = W * sharp;
    top.height = H * sharp;
  }
  addEventListener('resize', resize);
  // The menu wraps on narrow screens: cards sit on top of it, however tall it gets.
  new ResizeObserver(() => document.documentElement.style.setProperty('--dock', `${$('dock').offsetHeight}px`)).observe($('dock'));
  resize();

  function place(c, target, dist, near) {
    const cp = Math.cos(cam.pitch);
    c.position.set(target[0] + dist * cp * Math.sin(cam.yaw), target[1] + dist * Math.sin(cam.pitch), target[2] + dist * cp * Math.cos(cam.yaw));
    c.lookAt(target[0], target[1], target[2]);
    c.aspect = W / H;
    c.near = near;
    c.setViewOffset(W, H, shift.x, shift.y, W, H); // also updates the projection
    c.updateMatrixWorld();
  }

  let last = performance.now(), slow = 0, frames = 0, clock = 0, labelsWere = '', spotWas = '';
  function frame(now) {
    requestAnimationFrame(frame);
    const real = (now - last) / 1000, dt = Math.min(0.05, real);
    last = now;
    clock += dt;
    const started = !document.body.classList.contains('start');
    if (handsOn) readHands(now);

    // Slower devices get fewer pixels first, then fewer specks.
    if (!document.hidden && real < 0.5) { slow += real; frames++; }
    if (frames >= 50) {
      const fps = frames / slow;
      if (fps < 27 && quality > 0.5) { quality = Math.max(0.5, quality - 0.25); milky.setDetail(quality); resize(); }
      frames = slow = 0;
    }

    // Flights run on real time, so they last as long as their sound.
    let left = Math.min(real, 0.25);
    while (queue.length && left > 0) {
      const leg = queue[0];
      leg.t = (leg.t || 0) + left;
      left = leg.t - leg.time;
      leg.step(Math.min(1, leg.t / leg.time));
      if (leg.t >= leg.time) { queue.shift(); leg.done(); if (!queue.length && !room) showPanel(); }
    }
    if (started && !queue.length) { // the panel follows where we are, unless it was closed here
      const spot = room ? room.sys.name + world : nearPlace() ? focus.place.name : inTheOpen() ? 'open' : '';
      if (spot !== spotWas) { spotWas = spot; showPanel(); }
      guide.update(now);
    }
    if (!queue.length) {
      const before = cam.dist;
      cam.dist *= Math.exp((Math.log(cam.want) - Math.log(cam.dist)) * (1 - Math.exp(-dt * cam.rate)));
      if (!room) {
        slideTarget(before, cam.dist);
        // Zoomed in all the way but not quite there yet: glide the rest.
        if (aim?.lock && now - aim.time < 4000) cam.target = lerp3(cam.target, aim.pos, 1 - Math.exp(-dt * (cam.want < minSpace() * 4 ? 2.5 : 0.5)));
      }
    }

    // Turning: glide after a drag, ease to a chosen angle, drift when left alone.
    if (!pointers.size) {
      const spin = Math.hypot(cam.vx, cam.vy);
      if (spin > 0.001) { cam.yaw -= cam.vx * dt; cam.pitch = clamp(cam.pitch + cam.vy * dt, -1.5, 1.5); }
      const slowDown = Math.exp(-dt * 3.2);
      cam.vx *= slowDown;
      cam.vy *= slowDown;
      const k = 1 - Math.exp(-dt * 2);
      if (cam.sunny && world >= 0) { // swing round to the day side, a little across
        const p = room.bodies[world].group.position;
        cam.toYaw = Math.atan2(-p.x, -p.z) + 0.75;
      }
      if (cam.toYaw != null) { let d = (cam.toYaw - cam.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; cam.yaw += d * k; if (Math.abs(d) < 0.02) { cam.toYaw = null; cam.sunny = false; } }
      if (cam.toPitch != null) { cam.pitch += (cam.toPitch - cam.pitch) * k; if (Math.abs(cam.toPitch - cam.pitch) < 0.004) cam.toPitch = null; }
      if (!calm && now - idleSince > 3500) cam.yaw += dt * (world >= 0 ? 0.012 : 0.022);
    }

    const panelOpen = started && !$('panel').hidden && !($('panel').offsetParent === null && getComputedStyle($('panel')).display === 'none');
    const goal = !started ? { x: W > 900 ? -W * 0.14 : 0, y: W > 900 ? 0 : H * 0.12 } : panelOpen ? (W > 760 || H < 480 ? { x: 165, y: touring >= 0 ? H * 0.07 : 0 } : { x: 0, y: H * 0.19 }) : touring >= 0 || guide.practising ? { x: 0, y: H * 0.07 } : { x: 0, y: 0 };
    const k = 1 - Math.exp(-dt * 3);
    shift.x += (goal.x - shift.x) * k;
    shift.y += (goal.y - shift.y) * k;

    const px = H * dpr / 2 / HALF;
    let base = cam.target, spaceDist = cam.dist;
    if (room) { base = room.sys.pos; spaceDist = SPACE_MIN * Math.max(0.0002, cam.dist / SYSTEM_MAX); }
    place(camera, base, spaceDist, Math.max(0.00001, spaceDist * 0.02));
    milky.update(room ? SPACE_MIN : cam.dist, Math.sin(cam.pitch), px, dpr, clock, camera.position, base);
    renderer.clear();
    renderer.render(milky.scene, camera);

    if (room) {
      const before = world >= 0 ? room.bodies[world].group.position.clone() : null;
      const rang = room.update(clock, dt, inside, px, dpr, world);
      if (before) { // turn with the planet, so its sunny side stays in view
        const after = room.bodies[world].group.position;
        const swing = Math.atan2(after.x, after.z) - Math.atan2(before.x, before.z);
        if (Math.abs(swing) < 1) cam.yaw += swing;
      }
      if (!queue.length) {
        const aim = world >= 0 ? room.bodies[world].group.position : point.set(0, 0, 0).clone();
        slide.t = Math.min(1, slide.t + dt / 1.7);
        eye.lerpVectors(slide.from, aim, ease(slide.t));
      }
      place(inside, [eye.x, eye.y, eye.z], cam.dist, Math.max(0.02, cam.dist * 0.01));
      renderer.clearDepth();
      renderer.render(room.scene, inside);
      if (sound && started && !queue.length) {
        for (const o of rang) {
          const p = project(inside, o.group.position.x, o.group.position.y, o.group.position.z);
          sound.lap(room.bodies.indexOf(o), room.bodies.length, p ? (p.x / W) * 2 - 1 : 0);
        }
      }
    }
    drawLabels();

    if (started) {
      const wide = 2 * HALF * cam.dist * (W / H) * Astro.LY;
      const text = room ? 'Orbits and sizes not to scale' : `${Number(wide.toPrecision(2)).toLocaleString('en')} light years across`;
      if (text !== labelsWere) { $('scale').textContent = labelsWere = text; if (!queue.length) markDock(); }
      if (sound && frames % 20 === 0) sound.setDepth(room ? (world >= 0 ? 1 : 0.75) : clamp(1 - Math.log10(cam.dist / SPACE_MIN) / 6.2, 0, 0.6));
    }
  }

  // ---------------------------------------------------------------- opening
  const coarse = matchMedia('(pointer: coarse)').matches;
  const guide = Guide.create({
    way: () => (handsOn ? 'hands' : coarse ? 'touch' : 'mouse'),
    did: () => ({ ...did, flying: queue.length > 0, far: !room && cam.dist > 20000 }),
    begin: () => { wake(); if (document.body.classList.contains('start')) begin(); endTour(); hint(''); $('panel').hidden = true; },
    cheer: () => [0, 1, 2].forEach((i) => sound?.note([74, 77, 81][i], 0.08, i * 0.1)),
  });
  $('helpButton').addEventListener('click', guide.open);
  $('introHelp').addEventListener('click', guide.open);
  let firstVisit = false;
  try { firstVisit = !localStorage.getItem('explorer-seen'); localStorage.setItem('explorer-seen', '1'); } catch { /* private window */ }

  $('enter').textContent = 'Explore';
  $('enter').disabled = $('enterHands').disabled = false;
  function begin() {
    document.body.classList.remove('start');
    cam.want = 40000 * (portrait() ** 0.8);
    cam.toPitch = 0.72;
    cam.rate = 1.5;
    idleSince = performance.now();
    showPanel();
    let wanted = '';
    try { wanted = decodeURIComponent(location.hash.slice(1)); } catch { /* not a name */ }
    const dest = wanted && find(wanted);
    if (dest) go(dest);
  }
  const wake = () => { sound = sound || new Sound(); sound.ctx.resume(); };
  $('enter').addEventListener('click', () => {
    wake();
    begin();
    if (firstVisit) { firstVisit = false; guide.open(); }
    else hint(coarse ? 'Drag to turn, spread two fingers to fly in, tap anything to visit it.' : 'Drag to turn, scroll towards any spot to fly there, click anything to visit it.', 8000);
  });
  $('enterHands').addEventListener('click', async () => {
    wake();
    $('enter').disabled = $('enterHands').disabled = true;
    const ok = await startHands((text, bad) => { $('status').textContent = text; $('status').className = bad ? 'bad' : ''; });
    $('enter').disabled = $('enterHands').disabled = false;
    if (!ok) return;
    begin();
    if (firstVisit) { firstVisit = false; guide.open(); } else hint(HAND_HELP, 10000);
  });
  cam.pitch = 0.5;
  cam.dist = 34000;
  cam.want = 34000;
  requestAnimationFrame(frame);
  window.explorer = { go, find, state: () => ({ cam, did, focus: focus.sys?.name || focus.place?.name || focus.type, room: room && room.sys.name, world, flying: queue.length > 0, fps: frames / slow, quality }) };
})();
