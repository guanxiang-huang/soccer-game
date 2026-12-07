// Synthesised match sounds — no audio files, everything comes from the
// WebAudio oscillator and noise graph. The context is created lazily on the
// first user gesture (a click or key press) so browsers allow it, and every
// call is a no-op while muted or before that first gesture.
let ctx = null;
let muted = false;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  } catch {
    ctx = null;
  }
}

export function setMuted(value) {
  muted = value;
}
export function isMuted() {
  return muted;
}

function tone(freq, seconds, type, gain, when = 0, slideTo = null) {
  if (!ctx || muted) return;
  try {
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  } catch {
    // Sound is garnish; a failed beep must never break the match.
  }
}

function noise(seconds, gain, filterFreq, when = 0) {
  if (!ctx || muted) return;
  try {
    const t0 = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    src.connect(filter).connect(amp).connect(ctx.destination);
    src.start(t0);
  } catch {
    // See tone(): never let audio break the game.
  }
}

// A boot thud: low sine drop plus a short noise burst.
export function playKick() {
  tone(150, 0.12, 'sine', 0.5, 0, 55);
  noise(0.07, 0.25, 900);
}

// The referee's whistle: a bright two-blast peep, or one long blast.
export function playWhistle(long = false) {
  if (long) {
    tone(2350, 0.9, 'square', 0.12, 0, 2100);
    tone(2480, 0.9, 'square', 0.06, 0, 2250);
    return;
  }
  tone(2350, 0.16, 'square', 0.12);
  tone(2350, 0.16, 'square', 0.12, 0.2);
}

// A goal: the crowd swells, then a whistle.
export function playGoal() {
  noise(1.4, 0.4, 700);
  noise(1.1, 0.3, 1400, 0.15);
  tone(660, 0.18, 'triangle', 0.18, 0.1);
  tone(880, 0.3, 'triangle', 0.18, 0.28);
  playWhistle();
}

// A soft click for menu buttons.
export function playClick() {
  tone(880, 0.06, 'triangle', 0.15);
}
