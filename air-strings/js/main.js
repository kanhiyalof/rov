// Puts it together: camera or mouse -> engine -> sound, and draws the picture.
{
  const $ = (id) => document.getElementById(id);
  const canvas = $('stage'), g = canvas.getContext('2d'), video = $('video');
  const TAU = Math.PI * 2;

  // ---- settings, remembered between visits ----
  const settings = {
    instrument: 'Harp', key: 0, scale: 'Minor', volume: 0.8, light: 0.85, echo: false,
    fingers: false, duet: false, skeleton: true, log: Math.min(innerWidth, innerHeight) > 600, mirror: true, space: true,
  };
  try {
    const saved = JSON.parse(localStorage.getItem('air-strings') || '{}');
    for (const k in settings) if (typeof saved[k] === typeof settings[k]) settings[k] = saved[k];
  } catch { /* storage blocked or damaged: use the defaults */ }
  if (!INSTRUMENTS[settings.instrument]) settings.instrument = 'Harp';
  if (!Music.SCALES[settings.scale]) settings.scale = 'Minor';
  if (!Music.NAMES[settings.key]) settings.key = 0;

  // ---- state ----
  const tracker = new Tracker(video), matcher = new HandMatcher(), loop = new Loop();
  let mode = 'intro'; // intro | camera | mouse
  let sound = null, skeletons = [], film = null, warmQueue = [], warmed = '';
  const sky = new Space.Sky(), calm = matchMedia('(prefers-reduced-motion: reduce)');
  let extraStars = [], nextConstellation = 0, skyName = '';
  const pointers = new Map(), sparks = [], logLines = [], shakes = new Map();

  const engine = new Engine(
    (length, current) => Music.noteForLength(length, settings.key, settings.scale, current), onEvent);

  // ---- picture geometry: the frame covers the window ----
  const view = { w: 1, h: 1, scale: 1, x: 0, y: 0, aspect: 9 / 16 };
  function layout() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    // Leave the size alone while filming: resizing breaks the video file.
    if (!film && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
    view.aspect = mode === 'camera' && video.videoWidth ? video.videoHeight / video.videoWidth
      : Math.min(2.4, Math.max(0.45, canvas.height / canvas.width));
    view.w = canvas.width;
    view.h = canvas.height;
    view.dpr = canvas.width / innerWidth;
    view.scale = Math.max(view.w, view.h / view.aspect);
    view.x = (view.w - view.scale) / 2;
    view.y = (view.h - view.scale * view.aspect) / 2;
  }
  const px = (p) => ({ x: view.x + p.x * view.scale, y: view.y + p.y * view.scale });
  const fromClient = (e) => ({
    x: (e.clientX * canvas.width / innerWidth - view.x) / view.scale,
    y: (e.clientY * canvas.height / innerHeight - view.y) / view.scale,
  });
  const color = (note, alpha = 1, light = 72) => `hsl(${((note * 7) % 12) * 30 + 48} 95% ${light}% / ${alpha})`;

  // ---- what happens when the engine reports something ----
  function say(left, right, hue = 'dim') {
    logLines.push({ left, right, hue });
    if (logLines.length > 10) logLines.shift();
  }

  function onEvent(type, d) {
    const n = d.string && Music.name(d.string.note);
    if (type === 'hand') say(d.hand.solo ? 'pointer down' : 'new hand, 21 points', 'follow it', 'green');
    if (type === 'lost' && !d.hand.solo) say('hand left the picture', 'let it go', 'red');
    if (type === 'pinch' && !d.hand.solo) say(`fingers touch, gap ${d.hand.gap.toFixed(2)}`, 'pinch', 'blue');
    if (type === 'pull') say('pinch and pull', 'new string', 'blue');
    if (type === 'grab') say('pinch on an end', `move string ${d.number}`, 'blue');
    if (type === 'bend') say('pinch in the middle', `bend string ${d.number}`, 'blue');
    if (type === 'fixed') say(`let go, ${Math.round(d.length * 1000)} wide`, `string ${d.number} is ${n}`, 'blue');
    if (type === 'remove') say('string closed up', 'removed', 'red');
    if (type === 'pluck') {
      say(d.speed == null ? 'let go of the bend' : `flick ${d.speed.toFixed(1)} widths/s`, `play ${n}`, 'yellow');
      const event = {
        instrument: settings.instrument, note: d.note, velocity: d.velocity,
        pan: Math.max(-0.8, Math.min(0.8, (d.at.x - 0.5) * 1.6)), id: d.string.id, at_: d.at,
      };
      if (sound) {
        sound.play({ ...event, voice: event.id });
        loop.add(event, sound.now);
      }
      shake(d.string.id, d.velocity, d.at);
    }
    if (['pull', 'pluck', 'fixed', 'remove', 'grab', 'bend'].includes(type)) coach(type);
  }

  function shake(id, velocity, at) {
    const s = engine.strings.find((o) => o.id === id);
    if (!s) return;
    shakes.set(id, { t: performance.now(), v: velocity });
    const count = calm.matches ? 0 : 14 + velocity * 40;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, v = Math.random() ** 2 * 0.5 * velocity + 0.02;
      sparks.push({ x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.08, life: 1, note: s.note });
    }
    if (settings.space && velocity > 0.8) sky.meteor(performance.now());
    if (sparks.length > 700) sparks.splice(0, sparks.length - 700);
  }

  // ---- first-time guidance, one step at a time ----
  let lesson = 0;
  const LESSONS = {
    camera: [
      ['pull', 'Pinch thumb and finger on both hands, then pull them apart'],
      ['fixed', 'Open your hands to let go of the string'],
      ['pluck', 'Flick a finger across the string'],
      ['bend', 'Pinch the middle and pull to bend. Pinch an end to move it'],
    ],
    mouse: [
      ['fixed', 'Drag to draw a string'],
      ['pluck', 'Sweep across it to play. On a touch screen, tap it'],
      ['bend', 'Drag the middle to bend it. Drag an end to move it'],
    ],
  };
  function coach(type) {
    const steps = LESSONS[mode];
    if (!steps) return;
    const done = steps.findIndex(([t]) => t === type);
    if (done >= lesson) lesson = done + 1;
    const step = steps[lesson];
    $('hint').hidden = !step;
    if (step) $('hint').textContent = step[1];
  }

  // ---- ready-made layouts. Lengths come from the notes, so the length rule still holds ----
  function clearAll() {
    engine.clear();
    shakes.clear();
    extraStars = [];
    skyName = '';
  }
  function constellation(index, box) {
    clearAll();
    const c = Space.CONSTELLATIONS[index], { lines, extra } = Space.chart(c, box);
    for (const [a, b] of lines) engine.addString(a, b);
    extraStars = extra;
    skyName = c.name;
  }
  function stars() {
    const h = view.aspect;
    constellation(nextConstellation, { x: 0.12, y: 0.13 * h, w: 0.76, h: Math.min(0.64 * h, 0.8) });
    nextConstellation = (nextConstellation + 1) % Space.CONSTELLATIONS.length;
  }
  function preset(kind) {
    clearAll();
    const h = view.aspect;
    if (kind === 'harp') {
      const notes = Music.scaleRun(settings.key, settings.scale, 60, 8).filter((n) => n <= Music.HIGH);
      const lean = 0.62, top = 0.08 * h;
      notes.forEach((n, i) => {
        const l = Music.lengthForNote(n), x = 0.12 + i * 0.075;
        // Tilt further if the picture is too low for the string.
        const dy = Math.min(l * Math.cos(lean), h * 0.68), dx = Math.sqrt(l * l - dy * dy);
        engine.addString({ x: x + dx, y: top }, { x, y: top + dy });
      });
    } else {
      const { key, scale } = settings, size = Music.SCALES[scale].length;
      const run = Music.scaleRun(key, scale, 48, size * 2 + 5);
      const chord = size === 7 ? [0, 2, 4, 7, 9, 11] : size === 12 ? [0, 3, 7, 12, 15, 19] : [0, 1, 3, size, size + 1, size + 3];
      chord.map((i) => run[i]).filter((n) => n <= Music.HIGH).forEach((n, i) => {
        const l = Music.lengthForNote(n), y = h * (0.16 + i * 0.1);
        engine.addString({ x: 0.5 - l / 2, y }, { x: 0.5 + l / 2, y });
      });
    }
  }

  // ---- sound start-up. Notes are computed in idle moments so the first pluck isn't late ----
  function wakeSound() {
    if (!sound) {
      sound = new Sound();
      sound.setVolume(settings.volume);
      sound.setEcho(settings.echo);
      setInterval(playLoop, 25);
    }
    sound.ctx.resume();
  }
  function warm() {
    const want = settings.instrument + settings.key + settings.scale;
    if (want !== warmed) {
      warmed = want;
      warmQueue = [];
      const has = Music.SCALES[settings.scale];
      for (let m = Music.LOW; m <= Music.HIGH; m++) if (has.includes((m - settings.key + 120) % 12)) warmQueue.push(m);
    }
    if (warmQueue.length) sound.buffer(settings.instrument, warmQueue.shift());
  }

  // ---- loop ----
  function playLoop() {
    for (const e of loop.due(sound.now + 0.12)) {
      const wait = e.when - sound.now;
      if (wait < -0.1) continue; // the tab was asleep, skip what was missed
      sound.play({ ...e, voice: 'loop' + e.id }, e.when);
      setTimeout(() => shake(e.id, e.velocity * 0.7, e.at_), Math.max(0, wait * 1000));
    }
  }
  function showLoop() {
    const b = $('loop');
    b.textContent = { idle: 'Record loop', record: 'Finish loop', play: 'Add layer', layer: 'Finish layer' }[loop.state];
    b.className = loop.state === 'record' || loop.state === 'layer' ? 'on' : loop.state === 'play' ? 'play' : '';
    $('unloop').disabled = loop.state === 'idle';
  }

  // ---- saving a video of the performance ----
  function toggleFilm() {
    if (film) return film.stop();
    const type = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm']
      .find((t) => window.MediaRecorder?.isTypeSupported(t));
    if (!type || !canvas.captureStream) return notice('This browser cannot save video. Try Chrome or Edge.');
    const picture = canvas.captureStream(30);
    const stream = new MediaStream([...picture.getVideoTracks(), ...sound.capture.stream.getAudioTracks()]);
    const parts = [];
    try {
      film = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 });
      film.ondataavailable = (e) => e.data.size && parts.push(e.data);
      film.onstop = () => {
        picture.getTracks().forEach((t) => t.stop());
        film = null;
        $('film').textContent = 'Save video';
        $('film').className = '';
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(parts, { type }));
        a.download = `air-strings.${type.includes('mp4') ? 'mp4' : 'webm'}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      };
      film.start(1000);
    } catch {
      film = null;
      return notice('Recording could not start in this browser.');
    }
    $('film').textContent = 'Stop video';
    $('film').className = 'on';
  }
  let noticeTimer = 0;
  function notice(text) {
    $('hint').textContent = text;
    $('hint').hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => coach(''), 4000);
  }

  // ---- controls ----
  const actions = {
    harp: () => preset('harp'),
    chord: () => preset('chord'),
    stars,
    undo: () => engine.undo(),
    clear: clearAll,
    loop: () => { loop.press(sound.now); showLoop(); },
    unloop: () => { loop.clear(); showLoop(); },
    film: toggleFilm,
  };
  const keys = { h: 'harp', g: 'chord', s: 'stars', z: 'undo', c: 'clear', l: 'loop', k: 'unloop', r: 'film' };
  $('bar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (b) { actions[b.dataset.do](); b.blur(); }
  });
  addEventListener('keydown', (e) => {
    if (mode === 'intro' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || /SELECT|INPUT/.test(e.target.tagName)) return;
    actions[keys[e.key.toLowerCase()]]?.();
  });

  const fill = (el, options) => el.append(...options.map(([value, text]) => new Option(text, value)));
  fill($('instrument'), Object.keys(INSTRUMENTS).map((n) => [n, n]));
  fill($('key'), Music.NAMES.map((n, i) => [i, n]));
  fill($('scale'), Object.keys(Music.SCALES).map((n) => [n, n]));
  for (const name in settings) {
    const el = $(name), box = el.type === 'checkbox';
    if (box) el.checked = settings[name]; else el.value = settings[name];
    el.addEventListener('input', () => {
      settings[name] = box ? el.checked : typeof settings[name] === 'number' ? Number(el.value) : el.value;
      try { localStorage.setItem('air-strings', JSON.stringify(settings)); } catch { /* not saved */ }
      if (name === 'key' || name === 'scale') engine.retuneAll();
      if (name === 'volume') sound.setVolume(settings.volume);
      if (name === 'echo') sound.setEcho(settings.echo);
      if (name === 'duet') tracker.setMaxHands(settings.duet ? 4 : 2);
      if (el.tagName === 'SELECT') el.blur();
    });
  }
  const fold = (open) => {
    $('bar').classList.toggle('open', open);
    $('fold').textContent = open ? 'Hide controls' : 'Controls';
    $('fold').setAttribute('aria-expanded', open);
    if (!open) $('more').open = false;
  };
  $('fold').addEventListener('click', () => fold(!$('bar').classList.contains('open')));
  addEventListener('pointerdown', (e) => {
    if (!$('more').contains(e.target)) $('more').open = false;
    if (e.target === canvas) fold(false);
  });

  // ---- mouse and touch: each pointer is a hand that pinches while pressed ----
  function point(e) {
    if (mode === 'intro') return;
    if (e.type === 'pointerleave' || e.type === 'pointercancel' || (e.type === 'pointerup' && e.pointerType !== 'mouse')) {
      const p = pointers.get(e.pointerId);
      if (p) p.gone = true;
    } else pointers.set(e.pointerId, { gone: false });
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.pos = fromClient(e);
    p.down = e.buttons > 0 && !p.gone;
    // Feed the engine right away: waiting for the next frame would lose quick taps.
    const list = [...pointers].filter(([, q]) => !q.gone)
      .map(([id, q]) => ({ id: 'p' + id, pos: q.pos, tips: [q.pos], gap: q.down ? 0 : 1, solo: true }));
    engine.update(list, performance.now(), 'pointer');
    if (p.gone) pointers.delete(e.pointerId);
  }
  canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId));
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(t, point);

  // ---- start ----
  function enter(next) {
    mode = next;
    clearAll();
    logLines.length = 0;
    layout();
    $('intro').hidden = true;
    $('bar').hidden = false;
    coach('');
  }
  $('mouse').addEventListener('click', () => { wakeSound(); enter('mouse'); });
  $('start').addEventListener('click', async () => {
    wakeSound();
    const status = $('status');
    status.className = '';
    status.textContent = 'Allow the camera if asked. Loading the hand tracker, about 20 MB the first time.';
    $('start').disabled = true;
    try {
      await tracker.start(settings.duet ? 4 : 2);
      if (mode === 'intro') enter('camera'); else video.srcObject.getTracks().forEach((t) => t.stop());
    } catch (e) {
      console.error(e);
      status.className = 'bad';
      status.textContent = {
        NotAllowedError: 'The camera is blocked. Allow it in the address bar, then try again.',
        NotFoundError: 'No camera found. You can still play with the mouse.',
        NotReadableError: 'Another app is using the camera. Close it, then try again.',
      }[e.name] || e.message;
    }
    $('start').disabled = false;
  });

  // ---- drawing ----
  const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]];

  function drawVideo() {
    g.globalAlpha = settings.light;
    g.save();
    if (settings.mirror) { g.translate(view.w, 0); g.scale(-1, 1); }
    g.drawImage(video, view.x, view.y, view.scale, view.scale * view.aspect);
    g.restore();
    g.globalAlpha = 1;
  }

  function drawHands() {
    const u = view.scale / 1000;
    for (const lm of skeletons) {
      const p = lm.map(px);
      g.strokeStyle = '#ff3b30';
      g.lineWidth = 2.2 * u;
      g.beginPath();
      for (const bone of BONES) bone.forEach((n, i) => (i ? g.lineTo(p[n].x, p[n].y) : g.moveTo(p[n].x, p[n].y)));
      g.stroke();
      g.fillStyle = '#7dff5a';
      g.beginPath();
      for (const q of p) { g.moveTo(q.x + 4 * u, q.y); g.arc(q.x, q.y, 4 * u, 0, TAU); }
      g.fill();
    }
  }

  function drawStar(p, size) {
    const u = view.scale / 1000;
    g.fillStyle = 'rgb(170 200 255 / .28)';
    g.beginPath();
    g.arc(p.x, p.y, size * 0.62 * u, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    Space.flare(g, p.x, p.y, size * u);
  }

  // The logo is part of the picture, so saved videos carry it too. Its blue
  // needs a light background, so it sits on a white plate.
  function drawLogo() {
    if (!LOGO.complete || !LOGO.naturalWidth) return;
    const d = view.dpr, w = Math.min(mode === 'intro' ? 250 : 168, innerWidth * 0.42) * d;
    const h = w * LOGO.naturalHeight / LOGO.naturalWidth, pad = w * 0.06, x = 14 * d, y = 22 * d;
    g.fillStyle = '#fff';
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w + pad * 2, h + pad * 2, 9 * d); else g.rect(x, y, w + pad * 2, h + pad * 2);
    g.fill();
    g.imageSmoothingQuality = 'high';
    g.drawImage(LOGO, x + pad, y + pad, w, h);
    if (!skyName || mode === 'intro') return;
    g.font = `600 ${22 * d}px system-ui, sans-serif`;
    g.textAlign = 'left';
    g.lineWidth = 4 * d;
    g.strokeStyle = 'rgb(8 11 31 / .6)';
    g.fillStyle = '#fff';
    g.strokeText(skyName, x + 2 * d, y + h + pad * 2 + 30 * d);
    g.fillText(skyName, x + 2 * d, y + h + pad * 2 + 30 * d);
  }

  function drawString(s, now) {
    const a = px(s.a), b = px(s.b), u = view.scale / 1000;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (len < 1) return;
    const nx = -dy / len, ny = dx / len;
    const hit = shakes.get(s.id), age = hit ? (now - hit.t) / 1000 : 9;
    const ring = hit ? hit.v * Math.exp(-age * 2.6) : 0;
    const amp = ring * Math.min(26 * u, len * 0.12);

    const trace = (k) => {
      g.beginPath();
      g.moveTo(a.x, a.y);
      if (s.bend) {
        const m = px(s.bend);
        g.lineTo(m.x, m.y);
      } else if (amp > 0.3) {
        for (let i = 1; i < 28; i++) {
          const t = i / 28, w = (Math.sin(Math.PI * t) * Math.cos(age * 47 + k) + 0.35 * Math.sin(TAU * t) * Math.sin(age * 71 + k * 2)) * amp;
          g.lineTo(a.x + dx * t + nx * w, a.y + dy * t + ny * w);
        }
      }
      g.lineTo(b.x, b.y);
      g.stroke();
    };
    g.lineCap = g.lineJoin = 'round';
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = color(s.note, 0.12 + 0.12 * ring);
    g.lineWidth = (16 + 14 * ring) * u;
    trace(0);
    g.strokeStyle = color(s.note, 0.35);
    g.lineWidth = 6 * u;
    trace(0);
    if (amp > 1) {
      g.strokeStyle = color(s.note, 0.4);
      g.lineWidth = 1 * u;
      trace(1.3); trace(2.6);
    }
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = color(s.note, 1, 88);
    g.lineWidth = 2.6 * u;
    trace(0);

    if (settings.space) {
      for (const p of [a, b]) drawStar(p, 13 + 9 * ring);
    } else {
      g.strokeStyle = '#fff';
      g.lineWidth = 2 * u;
      g.beginPath();
      for (const p of [a, b]) { g.moveTo(p.x + nx * 8 * u, p.y + ny * 8 * u); g.lineTo(p.x - nx * 8 * u, p.y - ny * 8 * u); }
      g.stroke();
    }

    // The name shows while the string is being handled and just after it sounds.
    const held = s.holdA || s.holdB || s.bend, show = held ? 1 : Math.max(0, 1.4 - age);
    if (show > 0) {
      const side = ny > 0 ? -1 : 1;
      const bend = engine.bendAmount(s);
      g.globalAlpha = Math.min(1, show);
      g.font = `700 ${Math.max(14 * view.dpr, 19 * u)}px ui-monospace, Menlo, Consolas, monospace`;
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.strokeStyle = 'rgb(0 0 0 / .6)';
      g.lineWidth = 4 * u;
      const x = a.x + dx / 2 + nx * side * 24 * u, y = a.y + dy / 2 + ny * side * 24 * u;
      const text = Music.name(s.note) + (bend > 0.1 ? ` +${bend.toFixed(1)}` : '');
      g.strokeText(text, x, y);
      g.fillText(text, x, y);
      g.globalAlpha = 1;
    }
  }

  function drawSparks(dt) {
    g.globalCompositeOperation = 'lighter';
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= dt * 1.3;
      if (p.life <= 0) { sparks.splice(i, 1); continue; }
      p.vy += 0.35 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const q = px(p), r = (0.8 + 1.4 * p.life) * view.scale / 1000;
      g.fillStyle = color(p.note, p.life, 82);
      g.fillRect(q.x - r, q.y - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-over';
  }

  // Drawn on the canvas, not as HTML, so that it shows up in saved videos.
  const HUES = { dim: '#a9ada8', green: '#8ee07a', red: '#ff9180', blue: '#83d3f2', yellow: '#ffd84d' };
  function drawLog() {
    const d = view.dpr, w = Math.min(410 * d, view.w - 20 * d), row = 17 * d, h = row * 12 + 20 * d;
    const x = view.w - w - 14 * d, y = view.h - h - ($('bar').offsetHeight + 28) * d;
    g.fillStyle = 'rgb(8 10 9 / .8)';
    g.fillRect(x, y, w, h);
    g.font = `${12.5 * d}px ui-monospace, Menlo, Consolas, monospace`;
    g.textAlign = 'left';
    const put = (text, tx, line, fill) => { g.fillStyle = fill; g.fillText(text, x + tx * d, y + 18 * d + line * row); };
    put('live tracking', 12, 0, '#fff');
    if (mode === 'camera') {
      g.textAlign = 'right';
      put(`${Math.round(tracker.fps)} fps  ${Math.round(tracker.ms)} ms`, w / d - 12, 0, HUES.green);
      g.textAlign = 'left';
    }
    put(`hands ${skeletons.length}   points ${skeletons.length * 21}   strings ${engine.strings.length}`, 12, 1, HUES.yellow);
    logLines.forEach((l, i) => {
      g.globalAlpha = 0.4 + 0.6 * ((i + 1) / logLines.length);
      put('> ' + l.left, 12, i + 2, HUES[l.hue]);
      put('→ ' + l.right, 236, i + 2, '#fff');
    });
    g.globalAlpha = 1;
  }

  function drawLoopBar() {
    if (loop.state === 'idle') return;
    const recording = loop.state !== 'play', d = view.dpr;
    const x = view.w * (loop.state === 'record' ? 1 : loop.position(sound.now));
    g.fillStyle = recording ? '#ff4b3e' : '#ffd84d';
    if (settings.space && loop.state !== 'record') {
      g.fillRect(0, 8 * d, x - 12 * d, 3 * d);
      Space.rocket(g, x, 9.5 * d, d, calm.matches ? 0.5 : Math.random());
    } else g.fillRect(0, 0, x, 5 * d);
  }

  // ---- main loop ----
  let last = performance.now(), nextDemo = 0, demo = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    layout();

    if (mode === 'camera') {
      let found = null;
      try { found = tracker.read(now); } catch (e) { console.error(e); }
      if (found) {
        skeletons = found.map((lm) => lm.map((p) => ({ x: settings.mirror ? 1 - p.x : p.x, y: p.y * view.aspect })));
        engine.update(matcher.update(skeletons, now, settings.fingers), now);
      }
    } else if (mode === 'intro' && now > nextDemo) {
      if (!engine.strings.length) {
        const h = view.aspect, tall = h > 1;
        constellation(0, tall ? { x: 0.15, y: 0.2 * h, w: 0.7, h: 0.36 * h } : { x: 0.5, y: 0.14 * h, w: 0.42, h: 0.74 * h });
      }
      const s = engine.strings[demo++ % engine.strings.length];
      const t = 0.3 + Math.random() * 0.3;
      shake(s.id, 0.6, { x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t });
      nextDemo = now + 420;
    }

    if (sound) {
      for (const s of engine.strings) sound.slide(s.id, s.note + engine.bendAmount(s));
      warm();
    }

    g.fillStyle = '#101312';
    g.fillRect(0, 0, view.w, view.h);
    if (mode === 'camera') drawVideo();
    if (settings.space) sky.draw(g, view.w, view.h, view.dpr, now, mode === 'camera', calm.matches);
    if (mode !== 'intro' && settings.log) drawLog(); // under the strings, so it never hides them
    for (const s of engine.strings) drawString(s, now);
    if (settings.space) for (const p of extraStars) drawStar(px(p), 13);
    if (settings.skeleton) drawHands();
    drawSparks(dt);
    drawLogo();
    if (mode !== 'intro') drawLoopBar();
  }
  requestAnimationFrame(frame);
}
