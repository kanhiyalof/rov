// Loop recorder. Knows only about times (in seconds) and events, not about sound.
(function (root) {
  class Loop {
    constructor() { this.clear(); }
    clear() { this.state = 'idle'; this.events = []; this.start = 0; this.length = 0; this.cursor = 0; }

    // One button: record, play, add a layer, play, add a layer...
    press(now) {
      if (this.state === 'idle') {
        this.clear();
        this.state = 'record';
        this.start = now;
      } else if (this.state === 'record') {
        if (!this.events.length || now - this.start < 0.3) return this.clear();
        this.length = now - this.start;
        this.cursor = now;
        this.state = 'play';
      } else {
        this.state = this.state === 'play' ? 'layer' : 'play';
      }
    }

    add(event, now) {
      if (this.state === 'record') this.events.push({ ...event, at: now - this.start });
      else if (this.state === 'layer') this.events.push({ ...event, at: (now - this.start) % this.length });
    }

    position(now) { return this.length ? ((now - this.start) % this.length) / this.length : 0; }

    // Everything that should sound from the last call up to `until`.
    due(until) {
      const out = [];
      if (!this.length || until <= this.cursor) return out;
      for (const e of this.events) {
        let when = this.start + e.at + Math.ceil((this.cursor - this.start - e.at) / this.length) * this.length;
        for (; when < until; when += this.length) if (when >= this.cursor) out.push({ ...e, when });
      }
      this.cursor = until;
      return out.sort((a, b) => a.when - b.when);
    }
  }
  if (typeof module !== 'undefined') module.exports = { Loop }; else root.Loop = Loop;
})(this);
