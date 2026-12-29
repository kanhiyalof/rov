// Reads hand landmarks (21 points per hand) and turns them into moves:
// one pinch turns the view, two pinches zoom, a quick pinch selects.
(function (root) {
  const CFG = {
    on: 0.25, off: 0.42,   // thumb-index gap, relative to hand size, that starts and ends a pinch
    lost: 300,             // ms a hand may go missing
    tapTime: 380, tapMove: 0.025,
    settle: 60,            // ms before a pinch starts to turn the view
  };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  class Smooth { // one-euro filter: steady when still, quick when moving
    constructor() { this.v = null; this.d = 0; }
    next(x, dt) {
      if (this.v === null || dt <= 0) return (this.v = x);
      const k = (f) => 1 / (1 + 1 / (2 * Math.PI * f * dt));
      this.d += k(1) * ((x - this.v) / dt - this.d);
      this.v += k(1.2 + 9 * Math.abs(this.d)) * (x - this.v);
      return this.v;
    }
  }

  class Hands {
    constructor() { this.hands = []; this.next = 1; this.mode = 'none'; this.ref = null; }

    // list: landmarks per hand, x from 0 to 1 and already mirrored, y in the same unit.
    // Returns { turn: {x, y}, zoom, mid, taps: [{x, y}], cursors: [{x, y, pinching}] }.
  // mid is the point between two pinching hands, or null.
    update(list, now) {
      const out = { turn: { x: 0, y: 0 }, zoom: 1, mid: null, taps: [], cursors: [] };
      this.hands = this.hands.filter((h) => now - h.seen <= CFG.lost);
      const pairs = [];
      list.forEach((lm, i) => this.hands.forEach((h) => { const d = dist(lm[9], h.palm); if (d < 0.3) pairs.push({ i, h, d }); }));
      pairs.sort((a, b) => a.d - b.d);
      const owner = new Map(), used = new Set();
      for (const { i, h } of pairs) if (!owner.has(i) && !used.has(h)) { owner.set(i, h); used.add(h); }

      list.forEach((lm, i) => {
        let h = owner.get(i);
        if (!h) this.hands.push((h = { id: this.next++, sx: new Smooth(), sy: new Smooth(), pinching: false, seen: now }));
        const dt = (now - h.seen) / 1000, size = Math.max(dist(lm[0], lm[9]), 1.2 * dist(lm[5], lm[17]), 1e-6);
        h.seen = now;
        h.palm = lm[9];
        h.at = { x: h.sx.next((lm[4].x + lm[8].x) / 2, dt), y: h.sy.next((lm[4].y + lm[8].y) / 2, dt) };
        const gap = dist(lm[4], lm[8]) / size;
        if (!h.pinching && gap < CFG.on) {
          Object.assign(h, { pinching: true, since: now, from: { ...h.at }, moved: 0, alone: true });
        } else if (h.pinching && gap > CFG.off) {
          h.pinching = false;
          if (h.alone && now - h.since < CFG.tapTime && h.moved < CFG.tapMove) out.taps.push(h.from);
        }
        if (h.pinching) h.moved = Math.max(h.moved, dist(h.at, h.from));
        out.cursors.push({ x: h.at.x, y: h.at.y, pinching: h.pinching });
      });

      const held = this.hands.filter((h) => h.pinching);
      const mode = held.length >= 2 ? 'zoom' : held.length === 1 ? 'turn' : 'none';
      const key = mode + held.slice(0, 2).map((h) => h.id).join();
      if (mode === 'zoom') {
        held.forEach((h) => { h.alone = false; });
        const [a, b] = held, ref = { d: Math.max(0.03, dist(a.at, b.at)), x: (a.at.x + b.at.x) / 2, y: (a.at.y + b.at.y) / 2 };
        if (this.key === key) {
          out.zoom = this.ref.d / ref.d; // hands apart: closer
          out.turn = { x: ref.x - this.ref.x, y: ref.y - this.ref.y };
          out.mid = { x: ref.x, y: ref.y };
        }
        this.ref = ref;
      } else if (mode === 'turn') {
        const [h] = held;
        if (this.key === key && now - h.since > CFG.settle) out.turn = { x: h.at.x - this.ref.x, y: h.at.y - this.ref.y };
        this.ref = { ...h.at };
      }
      this.key = key;
      this.mode = mode;
      return out;
    }
  }

  const api = { Hands, HANDS_CFG: CFG };
  if (typeof module !== 'undefined') module.exports = api; else Object.assign(root, api);
})(this);
