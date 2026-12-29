// All sound is made here, live: a slow choir-like drone that changes with depth,
// a rush when travelling, and a bell for each planet that completes an orbit.
(function (root) {
  const CHORDS = [[38, 45, 52, 57, 62], [34, 46, 53, 57, 60], [41, 48, 52, 57, 64], [36, 43, 52, 55, 62]]; // Dm9, Bbmaj9, Fmaj7, Cadd9
  const BELLS = [50, 53, 55, 57, 60, 62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86]; // D minor pentatonic
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  class Sound {
    constructor() {
      const c = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
      this.on = true;
      this.out = c.createGain();
      const limit = c.createDynamicsCompressor();
      this.out.connect(limit).connect(c.destination);
      this.out.gain.value = 0.0001;
      this.out.gain.setTargetAtTime(0.8, c.currentTime, 1.2);

      this.space = c.createConvolver();
      const n = Math.floor(c.sampleRate * 5), hall = c.createBuffer(2, n, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = hall.getChannelData(ch);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
      }
      this.space.buffer = hall;
      const wet = c.createGain();
      wet.gain.value = 0.55;
      this.space.connect(wet).connect(this.out);

      const noise = (this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)), d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

      // The drone: five voices of two slightly detuned waves each.
      this.tone = c.createBiquadFilter();
      this.tone.type = 'lowpass';
      this.tone.frequency.value = 420;
      this.tone.Q.value = 0.4;
      const pad = c.createGain();
      pad.gain.value = 0.10;
      this.tone.connect(pad);
      pad.connect(this.out);
      pad.connect(this.space);
      this.voices = CHORDS[0].map((m, i) => {
        const level = c.createGain(), sway = c.createOscillator(), depth = c.createGain();
        level.gain.value = i ? 0.42 : 0.7;
        sway.frequency.value = 0.05 + i * 0.023;
        depth.gain.value = 0.2;
        sway.connect(depth).connect(level.gain);
        sway.start();
        level.connect(this.tone);
        return [-6, 6].map((cents) => {
          const o = c.createOscillator();
          o.type = i > 2 ? 'triangle' : 'sawtooth';
          o.frequency.value = hz(m);
          o.detune.value = cents + i;
          o.connect(level);
          o.start();
          return o;
        });
      });
      this.step = 0;
      this.timer = setInterval(() => this.nextChord(), 13000);
    }

    nextChord() {
      if (this.ctx.state !== 'running') return;
      const chord = CHORDS[++this.step % CHORDS.length];
      this.voices.forEach((pair, i) => pair.forEach((o) => o.frequency.setTargetAtTime(hz(chord[i]), this.ctx.currentTime + i * 0.25, 1.1)));
    }

    // 0 is the whole galaxy, 1 is beside a planet: closer sounds brighter.
    setDepth(x) { this.tone.frequency.setTargetAtTime(300 + 1100 * x * x, this.ctx.currentTime, 0.8); }

    toggle() {
      this.on = !this.on;
      this.out.gain.setTargetAtTime(this.on ? 0.8 : 0, this.ctx.currentTime, 0.12);
      return this.on;
    }
    sleep(hidden) { if (hidden) this.ctx.suspend(); else this.ctx.resume(); }

    travel(seconds) {
      const c = this.ctx, t = c.currentTime, src = c.createBufferSource(), band = c.createBiquadFilter(), g = c.createGain();
      src.buffer = this.noise;
      src.loop = true;
      band.type = 'bandpass';
      band.Q.value = 0.9;
      band.frequency.setValueAtTime(110, t);
      band.frequency.exponentialRampToValueAtTime(950, t + seconds * 0.55);
      band.frequency.exponentialRampToValueAtTime(90, t + seconds);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.32, t + seconds * 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      src.connect(band).connect(g);
      g.connect(this.out);
      g.connect(this.space);
      src.start(t);
      src.stop(t + seconds + 0.05);
    }

    note(midi, volume = 0.12, when = 0, pan = 0, ring = 2.6) {
      const c = this.ctx, t = c.currentTime + when, g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
      if (p.pan) p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      for (const [k, v, len] of [[1, 1, 1], [2.01, 0.4, 0.6], [3.98, 0.14, 0.3]]) {
        const o = c.createOscillator(), a = c.createGain();
        o.frequency.value = hz(midi) * k;
        a.gain.setValueAtTime(0.0001, t);
        a.gain.exponentialRampToValueAtTime(volume * v, t + 0.008);
        a.gain.exponentialRampToValueAtTime(0.0001, t + ring * len);
        o.connect(a).connect(g);
        o.start(t);
        o.stop(t + ring * len + 0.05);
      }
      g.connect(p);
      p.connect(this.out);
      p.connect(this.space);
    }

    // Short orbits ring high, long orbits ring low.
    lap(index, count, pan) {
      const low = Math.max(0, 11 - count), i = Math.min(BELLS.length - 1, low + (count - 1 - index) + (count < 4 ? 2 : 0));
      this.note(BELLS[Math.max(0, i)], 0.10, 0, pan, 3.2);
    }
    tick() { this.note(86, 0.025, 0, 0, 0.25); }
    // A few notes on arrival. Small worlds are high and quick, giants low and slow.
    arrive(radius) {
      const base = radius < 2 ? 9 : radius < 7 ? 6 : 2, gap = radius < 2 ? 0.11 : radius < 7 ? 0.16 : 0.24;
      [0, 2, 4, 5].forEach((k, i) => this.note(BELLS[base + k], 0.085, i * gap, (i - 1.5) * 0.3, 2.8));
    }
  }
  root.Sound = Sound;
})(this);
