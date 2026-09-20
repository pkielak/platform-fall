// ─── Sound (Web Audio API synth) ─────────────────────────────
//
// All SFX are synthesized at runtime from basic oscillator wave shapes
// (sine / triangle / square / sawtooth) with a short exponential-decay
// envelope — no audio assets needed. The AudioContext is created lazily
// on the first user gesture (see unlockAudio, called from input.js),
// since browsers keep contexts suspended until then.

/** Lazily-created shared AudioContext. */
let ctx = null;
/** Master gain node all SFX route through (keeps overall volume tasteful). */
let master = null;

/**
 * Creates (or resumes) the shared AudioContext. Must be called from a
 * user-gesture handler (keydown / touchstart) to satisfy autoplay policy.
 * Safe to call repeatedly; a no-op where Web Audio is unavailable.
 */
export function unlockAudio() {
  if (!ctx) {
    if (typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.25;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

/**
 * Plays a single oscillator tone with an optional pitch sweep and an
 * exponential decay envelope, routed through the master gain.
 * @param {object} o - Tone parameters.
 * @param {string} o.type - Wave shape: 'sine', 'square', 'sawtooth', or 'triangle'.
 * @param {number} o.from - Starting frequency (Hz).
 * @param {number} [o.to] - Ending frequency (Hz) for a sweep; omitted = constant pitch.
 * @param {number} o.dur - Duration in seconds.
 * @param {number} [o.delay] - Start offset from now (s) for arpeggios (default: 0).
 * @param {number} [o.gain] - Peak gain relative to the master gain (default: 1).
 */
function tone({ type, from, to, dur, delay = 0, gain = 1 }) {
  if (!ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  // Decay envelope: full gain at attack, ramped to silence by the end.
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur);
}

/**
 * Jump: bright rising sine sweep (320→640 Hz, ~0.12 s) — a light "boing".
 */
export function sfxJump() {
  tone({ type: 'sine', from: 320, to: 640, dur: 0.12 });
}

/**
 * Air jump (double jump): same shape an octave higher to signal that a
 * power segment was spent.
 */
export function sfxAirJump() {
  tone({ type: 'sine', from: 480, to: 960, dur: 0.14 });
}

/**
 * Landing: short low triangle thump (140→70 Hz, ~0.08 s) — soft "thud".
 */
export function sfxLanding() {
  tone({ type: 'triangle', from: 140, to: 70, dur: 0.08 });
}

/**
 * Filling a line: quick square arpeggio C5-E5-G5 (523/659/784 Hz) — a
 * cheerful "ta-daa".
 */
export function sfxLine() {
  tone({ type: 'square', from: 523, dur: 0.09, gain: 0.6 });
  tone({ type: 'square', from: 659, dur: 0.09, delay: 0.08, gain: 0.6 });
  tone({ type: 'square', from: 784, dur: 0.12, delay: 0.16, gain: 0.6 });
}

/**
 * Filling one tile of the power bar: rising sawtooth sweep
 * (440→880 Hz, ~0.15 s) — a "power-up" shimmer.
 */
export function sfxPower() {
  tone({ type: 'sawtooth', from: 440, to: 880, dur: 0.15, gain: 0.5 });
}
