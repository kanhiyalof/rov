// Sound. Every note is computed here, there are no samples to download.
(function (root) {
  const INSTRUMENTS = {
    'Harp':   { shift: 0,   make: (sr, f) => string(sr, f, { ring: 4, damp: 0.5, soften: 3 }) },
    'Guitar': { shift: 0,   make: (sr, f) => string(sr, f, { ring: 3, damp: 0.35, soften: 1 }) },
    'Sitar':  { shift: 0,   make: (sr, f) => string(sr, f, { ring: 4, damp: 0.12, soften: 0, buzz: 2.5 }) },
    'Bass':   { shift: -12, make: (sr, f) => string(sr, f, { ring: 3, damp: 0.5, soften: 4 }) },
    'Bells':  { shift: 12,  make: (sr, f) => partials(sr, f, 3.5, 0.002,
      [[1, 1, 1], [2.0, 0.5, 0.7], [2.76, 0.45, 0.5], [5.4, 0.25, 0.25], [8.93, 0.12, 0.12]]) },
    'Glass pad': { shift: 0, make: (sr, f) => partials(sr, f, 4, 0.12,
      [[1, 1, 1], [1.004, 0.8, 1], [2, 0.35, 0.8], [3.003, 0.2, 0.6], [4, 0.08, 0.4]]) },
  };

  function finish(out, sr) {
    let mean = 0, peak = 1e-9;
    for (const v of out) mean += v;
    mean /= out.length;
    for (let i = 0; i < out.length; i++) { out[i] -= mean; peak = Math.max(peak, Math.abs(out[i])); }
    const fade = Math.floor(sr * 0.05);
    for (let i = 0; i < out.length; i++) out[i] *= (0.8 / peak) * Math.min(1, (out.length - i) / fade);
    return out;
  }

  // Karplus-Strong plucked string: a burst of noise going round a delay line
  // exactly one period long, losing a little treble and energy on each trip.
  function string(sr, f, { ring, damp, soften, buzz = 0 }) {
    const out = new Float32Array(Math.floor(sr * ring));
    const period = sr / f - damp;
    let n = Math.floor(period), frac = period - n;
    if (frac < 0.1) { n--; frac++; }
    const ap = (1 - frac) / (1 + frac); // all-pass that supplies the part-sample delay
    const line = new Float32Array(n);
    for (let i = 0; i < n; i++) line[i] = Math.random() * 2 - 1;
    for (let k = 0; k < soften; k++) for (let i = 0; i < n; i++) line[i] = (line[i] + line[(i + 1) % n]) / 2;
    const loss = Math.pow(10, -3 / (f * ring));
    let last = 0, apIn = 0, apOut = 0;
    for (let i = 0, p = 0; i < out.length; i++) {
      const x = line[p];
      out[i] = buzz ? Math.tanh(x * buzz) : x;
      const low = ((1 - damp) * x + damp * last) * loss;
      last = x;
      apOut = ap * low + apIn - ap * apOut;
      apIn = low;
      line[p] = apOut;
      p = (p + 1) % n;
    }
    return finish(out, sr);
  }

  // Sum of decaying sine waves: [frequency ratio, level, relative ring time].
  function partials(sr, f, ring, attack, list) {
    const out = new Float32Array(Math.floor(sr * ring));
    for (const [ratio, level, life] of list) {
      const w = (2 * Math.PI * f * ratio) / sr;
      if (w > Math.PI * 0.9) continue;
      const decay = Math.exp(-5 / (sr * ring * life));
      let env = level;
      for (let i = 0; i < out.length; i++) { out[i] += Math.sin(w * i) * env; env *= decay; }
    }
    for (let i = 0; i < attack * sr; i++) out[i] *= i / (attack * sr);
    return finish(out, sr);
  }

  class Sound {
    constructor() {
      const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }));
      this.cache = new Map();
      this.voices = new Map(); // string id -> its ringing note

      this.input = ctx.createGain();
      this.input.gain.value = 0.5; // headroom, so a full strum doesn't distort
      this.volume = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.ratio.value = 6;

      const room = ctx.createConvolver();
      room.buffer = this.impulse(2.4);
      const roomLevel = ctx.createGain();
      roomLevel.gain.value = 0.35;

      const delay = ctx.createDelay(1), feedback = ctx.createGain();
      this.echo = ctx.createGain();
      delay.delayTime.value = 0.33;
      feedback.gain.value = 0.42;
      this.echo.gain.value = 0;

      this.input.connect(this.volume);
      this.input.connect(room).connect(roomLevel).connect(this.volume);
      this.input.connect(this.echo).connect(delay).connect(this.volume);
      delay.connect(feedback).connect(delay);
      this.volume.connect(limiter).connect(ctx.destination);
      this.capture = ctx.createMediaStreamDestination();
      limiter.connect(this.capture);
    }

    get now() { return this.ctx.currentTime; }
    setVolume(v) { this.volume.gain.setTargetAtTime(v, this.now, 0.02); }
    setEcho(on) { this.echo.gain.setTargetAtTime(on ? 0.4 : 0, this.now, 0.02); }

    impulse(seconds) {
      const { sampleRate } = this.ctx, n = Math.floor(sampleRate * seconds);
      const buffer = this.ctx.createBuffer(2, n, sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = buffer.getChannelData(c);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
      }
      return buffer;
    }

    buffer(instrument, note) {
      const key = instrument + note;
      if (!this.cache.has(key)) {
        const { shift, make } = INSTRUMENTS[instrument], sr = this.ctx.sampleRate;
        const data = make(sr, 440 * Math.pow(2, (note + shift - 69) / 12));
        const buffer = this.ctx.createBuffer(1, data.length, sr);
        buffer.copyToChannel(data, 0);
        this.cache.set(key, buffer);
      }
      return this.cache.get(key);
    }

    // `voice` groups notes on one string: a new one cuts off the last, as on a real string.
    play({ instrument, note, velocity, pan = 0, voice }, when = this.now) {
      const { ctx } = this;
      when = Math.max(when, this.now);
      const old = this.voices.get(voice);
      if (old) {
        old.gain.gain.setTargetAtTime(0, when, 0.015);
        old.source.stop(when + 0.12);
      }
      const source = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), gain = ctx.createGain();
      source.buffer = this.buffer(instrument, note);
      tone.type = 'lowpass'; // a soft touch is darker, not just quieter
      tone.frequency.value = 900 + 11000 * velocity * velocity;
      gain.gain.value = 0.15 + 0.6 * velocity;
      source.connect(tone).connect(gain);
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        gain.connect(p).connect(this.input);
      } else gain.connect(this.input);
      source.start(when);
      const v = { source, gain, note, rate: 1 };
      this.voices.set(voice, v);
      source.onended = () => {
        gain.disconnect();
        if (this.voices.get(voice) === v) this.voices.delete(voice);
      };
    }

    // Slide a ringing note to a new pitch, for bends and for strings being stretched.
    slide(voice, note) {
      const v = this.voices.get(voice);
      if (!v) return;
      const rate = Math.pow(2, (note - v.note) / 12);
      if (Math.abs(rate - v.rate) < 0.0005) return;
      v.rate = rate;
      v.source.playbackRate.setTargetAtTime(rate, this.now, 0.03);
    }
  }

  const api = { INSTRUMENTS, Sound };
  if (typeof module !== 'undefined') module.exports = api; else Object.assign(root, api);
})(this);
