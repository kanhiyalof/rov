// The instrument itself: hands in, strings and plucks out. No camera, no DOM,
// no sound, so it can be tested on its own.
//
// Coordinates: x runs 0..1 across the picture, y uses the same unit (so it runs
// 0..height/width). Times are in milliseconds.
(function (root) {
  const CFG = {
    pinchOn: 0.25,     // thumb-index gap, relative to hand size, that starts a pinch
    pinchHold: 0.32,   // above this a held end stops following, so opening the hand doesn't drag it
    pinchOff: 0.42,    // and above this the pinch is over
    grabRadius: 0.065, // how close a pinch must be to a string end to pick it up
    bendRadius: 0.03,  // how close to the middle of a string to bend it
    settle: 50,        // ms a pinch must last before it takes hold of anything
    settleSpeed: 0.7,  // and the hand must be slower than this (widths per second)
    minLength: 0.05,   // shorter strings are thrown away
    minFlick: 0.25,    // slowest crossing (widths per second) that still sounds
    lostAfter: 300,    // ms a hand may go missing before it lets go
    cooldown: 90,      // ms before the same finger can sound the same string again
    maxGap: 250,       // ms between two sightings that still count as one movement
  };

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

  // Where p falls relative to the line a-b: t along it, s signed distance from it.
  function project(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1e-9;
    const px = p.x - a.x, py = p.y - a.y;
    return { t: (px * dx + py * dy) / (len * len), s: (dx * py - dy * px) / len };
  }

  class Engine {
    // noteFor(length, current) gives a MIDI note. emit(type, detail) reports events.
    constructor(noteFor, emit = () => {}) {
      this.noteFor = noteFor;
      this.emit = emit;
      this.strings = [];
      this.hands = new Map();
      this.nextId = 1;
    }

    addString(a, b) {
      const s = {
        id: this.nextId++, a: { ...a }, b: { ...b }, holdA: null, holdB: null,
        bend: null, note: null, pa: { ...a }, pb: { ...b },
      };
      this.retune(s);
      this.strings.push(s);
      return s;
    }

    length(s) { return dist(s.a, s.b); }
    number(s) { return this.strings.indexOf(s) + 1; }
    retune(s) { s.note = this.noteFor(this.length(s), s.note); }
    retuneAll() { for (const s of this.strings) { s.note = null; this.retune(s); } }
    bendAmount(s) { return s.bend ? Math.min(3, s.bend.d * 20) : 0; } // semitones

    remove(s) {
      const number = this.number(s);
      this.strings = this.strings.filter((o) => o !== s);
      for (const h of this.hands.values()) if (h.role && h.role.s === s) h.role = null;
      this.emit('remove', { string: s, number });
    }

    undo() {
      if (this.strings.length) this.remove(this.strings[this.strings.length - 1]);
    }

    clear() {
      this.strings = [];
      for (const h of this.hands.values()) h.role = null;
    }

    // hands: [{ id, tips: [{x,y}], pos: {x,y}, gap, solo }]
    // `solo` marks a mouse or finger on glass, which draws a string by dragging.
    // `scope` names the source, so a mouse update doesn't make camera hands vanish.
    update(hands, now, scope = 'camera') {
      for (const s of this.strings) { s.pa = { ...s.a }; s.pb = { ...s.b }; }

      for (const input of hands) {
        let h = this.hands.get(input.id);
        if (!h) {
          h = { id: input.id, scope, pinching: false, role: null, hits: {}, tips: null, seen: now };
          this.hands.set(input.id, h);
          this.emit('hand', { hand: h });
        }
        h.prevTips = h.tips && now - h.seen <= CFG.maxGap && h.tips.length === input.tips.length ? h.tips : null;
        h.dt = now - h.seen;
        h.seen = now;
        h.speed = h.pos && h.dt > 0 ? (dist(input.pos, h.pos) / h.dt) * 1000 : 0;
        h.tips = input.tips;
        h.pos = input.pos;
        h.gap = input.gap;
        h.solo = !!input.solo;
        if (!h.pinching && h.gap < CFG.pinchOn) {
          h.pinching = true;
          h.pinchedAt = now;
          h.empty = false;
          this.emit('pinch', { hand: h });
        } else if (h.pinching && h.gap > CFG.pinchOff) {
          this.letGo(h, now);
        }
      }

      for (const h of [...this.hands.values()]) {
        if (h.scope === scope && now - h.seen > (h.solo ? 0 : CFG.lostAfter)) {
          this.letGo(h, now);
          this.hands.delete(h.id);
          this.emit('lost', { hand: h });
        }
      }

      // Fingers often close for a moment in the middle of a flick. So a pinch only
      // takes hold once it has lasted a little and the hand has slowed down.
      for (const h of this.hands.values()) {
        if (!h.pinching || h.role || h.empty) continue;
        if (!h.solo && (now - h.pinchedAt < CFG.settle || h.speed > CFG.settleSpeed)) continue;
        this.pickUp(h);
        h.empty = !h.role;
      }
      this.pullNew(now);
      for (const h of this.hands.values()) if (h.scope === scope && h.pinching) this.follow(h);
      for (const h of this.hands.values()) if (h.scope === scope && !h.pinching) this.flick(h, now);
    }

    pickUp(h) {
      let best = null, bestD = CFG.grabRadius;
      for (const s of this.strings) {
        for (const end of ['a', 'b']) {
          const d = dist(h.pos, s[end]);
          if (d < bestD && !s[end === 'a' ? 'holdA' : 'holdB']) { best = { s, end }; bestD = d; }
        }
      }
      if (best) {
        h.role = { kind: 'end', ...best };
        best.s[best.end === 'a' ? 'holdA' : 'holdB'] = h.id;
        this.emit('grab', { hand: h, string: best.s, number: this.number(best.s) });
        return;
      }
      bestD = CFG.bendRadius;
      for (const s of this.strings) {
        if (s.holdA || s.holdB || s.bend) continue;
        const p = project(h.pos, s.a, s.b);
        if (p.t > 0 && p.t < 1 && Math.abs(p.s) < bestD) { best = { s, t: p.t }; bestD = Math.abs(p.s); }
      }
      if (best) {
        h.role = { kind: 'bend', s: best.s };
        best.s.bend = { hand: h.id, t: best.t, d: 0, x: h.pos.x, y: h.pos.y };
        this.emit('bend', { hand: h, string: best.s, number: this.number(best.s) });
      }
    }

    // Two empty pinches pull a new string out of the air. A hand that touched an
    // old string a moment ago still counts as empty: it was only passing over it.
    pullNew(now) {
      const free = [];
      for (const h of this.hands.values()) {
        if (!h.pinching) continue;
        if (h.solo) {
          if (!h.role && h.pinchedAt === now) {
            const s = this.addString(h.pos, h.pos);
            s.holdB = h.id;
            h.role = { kind: 'end', s, end: 'b' };
            this.emit('pull', { string: s });
          }
        } else if (h.empty || (h.role && h.role.kind === 'bend' && now - h.pinchedAt < 350)) free.push(h);
      }
      if (free.length < 2 || !free.some((h) => h.empty)) return;
      const [g, h] = free;
      for (const o of [g, h]) if (o.role) o.role.s.bend = null;
      const s = this.addString(g.pos, h.pos);
      s.holdA = g.id;
      s.holdB = h.id;
      g.role = { kind: 'end', s, end: 'a' };
      h.role = { kind: 'end', s, end: 'b' };
      g.empty = h.empty = false;
      this.emit('pull', { string: s });
    }

    follow(h) {
      if (!h.role || h.gap > CFG.pinchHold) return;
      const { s, kind, end } = h.role;
      if (kind === 'end') {
        s[end] = { ...h.pos };
        this.retune(s);
      } else if (s.bend) {
        const p = project(h.pos, s.a, s.b);
        Object.assign(s.bend, { x: h.pos.x, y: h.pos.y, d: Math.abs(p.s) });
      }
    }

    letGo(h, now) {
      h.pinching = false;
      const role = h.role;
      h.role = null;
      if (!role) return;
      const { s } = role;
      h.hits[s.id] = now; // opening the fingers is not a flick
      if (role.kind === 'bend') {
        const b = s.bend;
        s.bend = null;
        if (b) this.sound(s, lerp(s.a, s.b, b.t), Math.min(1, 0.45 + b.d * 5), null);
        return;
      }
      s[role.end === 'a' ? 'holdA' : 'holdB'] = null;
      if (s.holdA || s.holdB) {
        this.emit('half', { string: s });
      } else if (this.length(s) < CFG.minLength) {
        this.remove(s);
      } else {
        this.emit('fixed', { string: s, number: this.number(s), length: this.length(s) });
      }
    }

    // A fingertip sounds a string when it changes sides between two frames. Using
    // the string's old and new position as well catches a moving string, and a
    // fast finger that jumps right over it.
    flick(h, now) {
      if (!h.prevTips || h.dt <= 0) return;
      for (const s of this.strings) {
        if (s.holdA === h.id || s.holdB === h.id || s.bend || this.length(s) < CFG.minLength) continue;
        h.tips.forEach((tip, i) => {
          const p0 = project(h.prevTips[i], s.pa, s.pb), p1 = project(tip, s.a, s.b);
          if ((p0.s < 0) === (p1.s < 0)) return;
          const t = p0.t + (p1.t - p0.t) * (p0.s / (p0.s - p1.s));
          if (t < 0 || t > 1) return;
          const speed = (dist(tip, h.prevTips[i]) / h.dt) * 1000;
          const cross = (Math.abs(p1.s - p0.s) / h.dt) * 1000;
          const key = s.id + ':' + i;
          if (cross < CFG.minFlick || now - (h.hits[key] ?? -1e9) < CFG.cooldown ||
              now - (h.hits[s.id] ?? -1e9) < CFG.cooldown) return;
          h.hits[key] = now;
          this.sound(s, lerp(s.a, s.b, t), Math.min(1, 0.25 + 0.45 * Math.sqrt(cross / 1.5)), speed);
        });
      }
    }

    sound(s, at, velocity, speed) {
      this.emit('pluck', { string: s, number: this.number(s), note: s.note, at, velocity, speed });
    }
  }

  // One-euro filter: steady when the hand is still, quick when it moves.
  class Smooth {
    constructor(min = 1.5, beta = 12) { this.min = min; this.beta = beta; this.v = null; this.d = 0; }
    next(x, dt) {
      if (this.v === null || dt <= 0) return (this.v = x);
      const k = (fc) => 1 / (1 + 1 / (2 * Math.PI * fc * dt));
      this.d += k(1) * ((x - this.v) / dt - this.d);
      this.v += k(this.min + this.beta * Math.abs(this.d)) * (x - this.v);
      return this.v;
    }
  }

  // The tracker returns hands in no fixed order, so match each to the nearest
  // one from the last frame and give it a lasting id.
  class HandMatcher {
    constructor() { this.known = []; this.next = 1; }
    // landmarks: arrays of 21 {x,y} already in engine units.
    update(list, now, allFingers = false) {
      this.known = this.known.filter((k) => now - k.seen <= CFG.lostAfter);
      const pairs = [];
      list.forEach((lm, i) => this.known.forEach((k) => {
        const d = dist(lm[9], k.at);
        if (d < 0.25) pairs.push({ i, k, d });
      }));
      pairs.sort((p, q) => p.d - q.d);
      const owner = new Map(), used = new Set();
      for (const { i, k } of pairs) if (!owner.has(i) && !used.has(k)) { owner.set(i, k); used.add(k); }
      return list.map((lm, i) => {
        let k = owner.get(i);
        if (!k) {
          k = { id: 'h' + this.next++, sx: new Smooth(), sy: new Smooth(), seen: now };
          this.known.push(k);
        }
        const dt = (now - k.seen) / 1000;
        k.seen = now;
        k.at = lm[9];
        const size = Math.max(dist(lm[0], lm[9]), 1.2 * dist(lm[5], lm[17]), 1e-6);
        const mid = lerp(lm[4], lm[8], 0.5);
        return {
          id: k.id,
          gap: dist(lm[4], lm[8]) / size,
          pos: { x: k.sx.next(mid.x, dt), y: k.sy.next(mid.y, dt) },
          tips: (allFingers ? [8, 12, 16, 20] : [8]).map((n) => ({ x: lm[n].x, y: lm[n].y })),
        };
      });
    }
  }

  const api = { CFG, Engine, HandMatcher, project };
  if (typeof module !== 'undefined') module.exports = api; else Object.assign(root, api);
})(this);
