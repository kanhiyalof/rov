// The "How to use" window, and practice: small tasks that tick themselves off.
(function (root) {
  const ICONS = { // fingers or pointer are red dots, movement is drawn as arrows
    ready: '<rect x="13" y="8" width="22" height="15" rx="2"/><path d="M20 28h8M24 23v5"/><circle cx="24" cy="15.500" r="3"/><path d="M8 42c0-6 4-8 8-8M40 42c0-6-4-8-8-8"/>',
    turn: '<path d="M8 28c5 8 27 8 32 0M40 28l-7 1M40 28l1 7"/><circle class="dot" cx="24" cy="18" r="5"/>',
    fly: '<path d="M17 24H5M5 24l5-5M5 24l5 5M31 24h12M43 24l-5-5M43 24l-5 5"/><circle class="dot" cx="18" cy="24" r="4"/><circle class="dot" cx="30" cy="24" r="4"/>',
    scroll: '<rect x="16" y="6" width="16" height="26" rx="8"/><path d="M24 12v6M24 36v8M24 44l-4-4M24 44l4-4"/><circle class="dot" cx="24" cy="15" r="2.500"/>',
    move: '<path d="M10 32h28M38 32l-6-5M38 32l-6 5"/><circle class="dot" cx="17" cy="18" r="4"/><circle class="dot" cx="31" cy="18" r="4"/>',
    visit: '<circle cx="24" cy="24" r="15"/><circle cx="24" cy="24" r="9"/><circle class="dot" cx="24" cy="24" r="4"/>',
    jump: '<path d="M8 38C12 18 24 12 36 16M36 16l-8-4M36 16l-5 7"/><circle class="dot" cx="38" cy="30" r="4"/>',
  };

  const WAYS = {
    hands: { name: 'Hands', steps: [
      ['ready', 'Get ready', 'Press Hands in the menu and allow the camera. Sit about an arm\'s length away, with both hands in the picture.'],
      ['turn', 'Turn the view', 'Pinch your thumb and finger together, keep them closed, and move your hand.'],
      ['visit', 'Visit something', 'Hold the ring over a star, planet or name. Pinch quickly and let go.'],
      ['fly', 'Fly in and out', 'Pinch with both hands and pull them apart. You fly to the spot between your hands. Bring them together to fly out.'],
      ['move', 'Move sideways', 'Pinch with both hands and move them the same way.'],
    ] },
    mouse: { name: 'Mouse', steps: [
      ['turn', 'Turn the view', 'Hold the left button and drag.'],
      ['visit', 'Visit something', 'Click a star, planet or name.'],
      ['scroll', 'Fly in and out', 'Point at the place you want to reach, then scroll forward. You go where you point. Scroll back to fly out.'],
      ['move', 'Move sideways', 'Hold the right button and drag.'],
      ['jump', 'Jump', 'Double-click any empty spot to fly there.'],
    ] },
    touch: { name: 'Touch', steps: [
      ['turn', 'Turn the view', 'Drag with one finger.'],
      ['visit', 'Visit something', 'Tap a star, planet or name.'],
      ['fly', 'Fly in and out', 'Put two fingers on the place you want to reach and spread them. Pinch them together to fly out.'],
      ['move', 'Move sideways', 'Drag with two fingers.'],
      ['jump', 'Jump', 'Double-tap any empty spot to fly there.'],
    ] },
  };

  // Practice. done(now, was) compares what the visitor has done since the task began.
  const TASKS = [
    { title: 'Turn the galaxy', hands: 'Pinch with one hand and move it slowly.', mouse: 'Hold the left mouse button and drag.', touch: 'Drag with one finger.',
      done: (n, w) => n.turn - w.turn > 0.9 },
    { title: 'Visit something', hands: 'Hold the ring over a name, then pinch quickly and let go.', mouse: 'Click any name you see, such as "You are here".', touch: 'Tap any name you see, such as "You are here".',
      done: (n, w) => n.visit > w.visit && !n.flying },
    { title: 'Come back out', all: 'Press Milky Way in the menu. It always brings you back, even when you feel lost.',
      done: (n) => !n.flying && n.far },
    { title: 'Fly where you want', hands: 'Pinch with both hands over any part of the galaxy and pull them apart.', mouse: 'Point at any part of the galaxy and scroll forward.', touch: 'Put two fingers on any part of the galaxy and spread them.',
      done: (n, w) => n.fly - w.fly > 1.6 },
    { title: 'Move sideways', hands: 'Pinch with both hands and move them the same way.', mouse: 'Hold the right mouse button and drag.', touch: 'Drag with two fingers.',
      done: (n, w) => n.move - w.move > 260 },
  ];

  const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };

  // app: { way(), did(), begin(), onStart() }
  function create(app) {
    const $ = (id) => document.getElementById(id), box = $('help'), card = $('coach');
    let shown = 'mouse', task = -1, was = null, praise = 0;

    function show(way) {
      shown = way;
      for (const b of $('ways').children) b.ariaPressed = String(b.dataset.way === way);
      $('steps').replaceChildren(...WAYS[way].steps.map(([icon, title, text]) => {
        const li = make('li', { innerHTML: `<svg viewBox="0 0 48 48" aria-hidden="true">${ICONS[icon]}</svg>` });
        li.append(make('div', {}, make('h3', { textContent: title }), make('p', { textContent: text })));
        return li;
      }));
    }
    for (const way in WAYS) {
      const b = make('button', { type: 'button', textContent: WAYS[way].name, onclick: () => show(way) });
      b.dataset.way = way;
      $('ways').append(b);
    }

    function open() { stop(); show(app.way()); box.showModal(); box.scrollTop = 0; }
    function start() { box.close(); app.begin(); set(0); }
    function stop() { task = -1; praise = 0; card.hidden = true; }
    function set(i) {
      if (i >= TASKS.length) {
        task = TASKS.length;
        card.querySelector('h2').textContent = 'You are ready';
        card.querySelector('p').textContent = 'Type any planet or star under "Where to go?", or press Surprise me.';
        card.querySelector('small').textContent = '';
        $('coachSkip').hidden = true;
        $('coachEnd').textContent = 'Start exploring';
        return;
      }
      const t = TASKS[i];
      task = i;
      was = app.did();
      card.hidden = false;
      card.classList.remove('done');
      card.querySelector('small').textContent = `Practice ${i + 1} of ${TASKS.length}`;
      card.querySelector('h2').textContent = t.title;
      card.querySelector('p').textContent = t.all || t[app.way()];
      $('coachSkip').hidden = false;
      $('coachEnd').textContent = 'End practice';
    }
    // Called every frame.
    function update(now) {
      if (task < 0 || task >= TASKS.length) return;
      if (praise) { if (now > praise) { praise = 0; card.classList.remove('done'); set(task + 1); } return; }
      if (!TASKS[task].done(app.did(), was)) return;
      praise = now + 1300;
      card.classList.add('done');
      card.querySelector('p').textContent = 'Well done!';
      app.cheer();
    }
    $('practise').addEventListener('click', start);
    $('coachSkip').addEventListener('click', () => { praise = 0; set(task + 1); });
    $('coachEnd').addEventListener('click', stop);

    return { open, stop, update, get isOpen() { return box.open; }, get practising() { return task >= 0; }, get way() { return shown; } };
  }

  root.Guide = { create };
})(this);
