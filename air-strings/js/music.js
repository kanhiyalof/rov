// Notes, scales, and the rule that turns a string's length into a pitch.
(function (root) {
  const NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const SCALES = {
    'Minor': [0, 2, 3, 5, 7, 8, 10],
    'Major': [0, 2, 4, 5, 7, 9, 11],
    'Minor pentatonic': [0, 3, 5, 7, 10],
    'Major pentatonic': [0, 2, 4, 7, 9],
    'Blues': [0, 3, 5, 6, 7, 10],
    'Dorian': [0, 2, 3, 5, 7, 9, 10],
    'Harmonic minor': [0, 2, 3, 5, 7, 8, 11],
    'Hirajoshi': [0, 2, 3, 7, 8],
    'Mohanam': [0, 2, 4, 7, 9],
    'Bhairavi': [0, 1, 3, 5, 7, 8, 10],
    'Chromatic': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  };
  // Lengths are fractions of the picture width. Short is high, long is low.
  const SHORT = 0.08, LONG = 0.75, LOW = 48, HIGH = 84;

  const name = (m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  const inScale = (m, key, scale) => SCALES[scale].includes((((m - key) % 12) + 12) % 12);
  const pitchForLength = (len) =>
    Math.max(LOW, Math.min(HIGH, HIGH - ((len - SHORT) / (LONG - SHORT)) * (HIGH - LOW)));
  const lengthForNote = (m) => SHORT + ((HIGH - m) / (HIGH - LOW)) * (LONG - SHORT);

  // Nearest scale note. `current` adds a little stickiness, so a string held by
  // a slightly shaky hand does not flicker between two notes.
  function noteForLength(len, key, scale, current) {
    const p = pitchForLength(len);
    let best = null;
    for (let m = LOW; m <= HIGH; m++) {
      if (inScale(m, key, scale) && (best === null || Math.abs(m - p) < Math.abs(best - p))) best = m;
    }
    if (current != null && current !== best && inScale(current, key, scale) &&
        Math.abs(current - p) - Math.abs(best - p) < 0.4) return current;
    return best;
  }

  // `count` scale notes starting at the first key note at or above `from`.
  function scaleRun(key, scale, from, count, step = 1) {
    const notes = [];
    let m = from;
    while ((((m - key) % 12) + 12) % 12) m++;
    for (let i = 0; notes.length < count; m++) {
      if (inScale(m, key, scale) && i++ % step === 0) notes.push(m);
    }
    return notes;
  }

  const api = { NAMES, SCALES, LOW, HIGH, name, noteForLength, lengthForNote, scaleRun };
  if (typeof module !== 'undefined') module.exports = api; else root.Music = api;
})(this);
