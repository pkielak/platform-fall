// Unit tests for the Web Audio SFX synth (js/sound.js).
//
// jsdom has no AudioContext, so we install a fake one on window before
// importing the module. The fake records every oscillator created and
// the frequency/gain automation scheduled on it, letting us assert on
// wave shape, frequencies, and timing without any real audio hardware.

import { test, describe, expect, beforeAll, beforeEach } from 'vitest';

/** Recorded oscillators across all tests. */
const created = [];
/** Every FakeAudioContext instance, in construction order. */
const contexts = [];
let resumeCount = 0;

class FakeParam {
  constructor() { this.value = 0; this.sets = []; this.ramps = []; this.cancels = []; }
  setValueAtTime(v, t) { this.value = v; this.sets.push({ v, t }); }
  exponentialRampToValueAtTime(v, t) { this.ramps.push({ v, t }); }
  linearRampToValueAtTime(v, t) { this.ramps.push({ v, t }); }
  cancelScheduledValues(t) { this.cancels.push(t); }
}

class FakeNode {
  constructor() { this.connections = []; }
  connect(dst) { this.connections.push(dst); return dst; }
}

class FakeOscillator extends FakeNode {
  constructor() {
    super();
    this.type = 'sine';
    this.frequency = new FakeParam();
    this.startCalls = 0;
    this.stopCalls = 0;
    created.push(this);
  }
  start(t) { this.startCalls++; this.startTime = t; }
  stop(t) { this.stopCalls++; this.stopTime = t; }
}

class FakeGainNode extends FakeNode {
  constructor() { super(); this.gain = new FakeParam(); }
}

class FakeAudioContext {
  constructor() {
    this.state = 'running';
    this.currentTime = 0;
    this.destination = {};
    contexts.push(this);
  }
  resume() { resumeCount++; }
  createOscillator() { return new FakeOscillator(); }
  createGain() { return new FakeGainNode(); }
}

let unlockAudio, sfxJump, sfxAirJump, sfxLanding, sfxLine, sfxPower, sfxDeath;
let isMuted, toggleMute;

beforeAll(async () => {
  globalThis.window.AudioContext = FakeAudioContext;
  ({ unlockAudio, sfxJump, sfxAirJump, sfxLanding, sfxLine, sfxPower,
       sfxDeath, isMuted, toggleMute } =
    await import('../js/sound.js'));
  unlockAudio(); // create the (cached) context once, like a first keypress
  delete globalThis.window.AudioContext;
});

/**
 * Helper: the last oscillator created.
 * @returns {FakeOscillator} The most recently created oscillator.
 */
function lastOsc() { return created[created.length - 1]; }

describe('unlockAudio', () => {
  test('creates the AudioContext lazily on first call', () => {
    expect(contexts.length).toBe(1);
  });

  test('reuses the cached context and resumes it when suspended', () => {
    const ctx = contexts[0];
    const before = contexts.length;
    unlockAudio(); // running: no new context, no resume needed
    expect(contexts.length).toBe(before);
    ctx.state = 'suspended';
    unlockAudio();
    expect(contexts.length).toBe(before); // still reuses the cached one
    expect(resumeCount).toBe(1);
  });

  test('sfx functions are no-ops while the context is not running', () => {
    const ctx = contexts[0];
    const before = created.length;
    ctx.state = 'suspended'; // e.g. autoplay policy blocking the context
    sfxJump(); sfxLanding();
    expect(created.length).toBe(before); // nothing scheduled
    ctx.state = 'running'; // restore for the remaining tests
  });
});

describe('sfx wave shapes & frequencies', () => {
  test('jump: rising sine sweep 320→640 Hz, ~0.12 s', () => {
    sfxJump();
    const o = lastOsc();
    expect(o.type).toBe('sine');
    expect(o.frequency.sets[0].v).toBe(320);
    expect(o.frequency.ramps[0].v).toBe(640);
    expect(o.stopTime - o.startTime).toBeCloseTo(0.12, 5);
    expect(o.connections[0] instanceof FakeGainNode).toBe(true);
  });

  test('air jump: higher sine sweep 480→960 Hz (signals power spend)', () => {
    sfxAirJump();
    const o = lastOsc();
    expect(o.type).toBe('sine');
    expect(o.frequency.sets[0].v).toBe(480);
    expect(o.frequency.ramps[0].v).toBe(960);
  });

  test('landing: short falling triangle thump 140→70 Hz', () => {
    sfxLanding();
    const o = lastOsc();
    expect(o.type).toBe('triangle');
    expect(o.frequency.sets[0].v).toBe(140);
    expect(o.frequency.ramps[0].v).toBe(70);
    expect(o.stopTime - o.startTime).toBeLessThanOrEqual(0.09);
  });

  test('line clear: 3-note square arpeggio C5-E5-G5', () => {
    const before = created.length;
    sfxLine();
    const notes = created.slice(before);
    expect(notes.length).toBe(3);
    for (const n of notes) expect(n.type).toBe('square');
    expect(notes.map(n => n.frequency.sets[0].v)).toEqual([523, 659, 784]);
    // Notes start sequentially (arpeggio, not chord)
    expect(notes[1].startTime).toBeGreaterThan(notes[0].startTime);
    expect(notes[2].startTime).toBeGreaterThan(notes[1].startTime);
  });

  test('power tile: rising sawtooth sweep 440→880 Hz', () => {
    sfxPower();
    const o = lastOsc();
    expect(o.type).toBe('sawtooth');
    expect(o.frequency.sets[0].v).toBe(440);
    expect(o.frequency.ramps[0].v).toBe(880);
  });

  test('death: descending sine sweep 300→80 Hz, ~0.5 s', () => {
    sfxDeath();
    const o = lastOsc();
    expect(o.type).toBe('sine');
    expect(o.frequency.sets[0].v).toBe(300);
    expect(o.frequency.ramps[0].v).toBe(80);
    expect(o.stopTime - o.startTime).toBeCloseTo(0.5, 5);
    expect(o.connections[0] instanceof FakeGainNode).toBe(true);
  });

  test('every tone uses a decay envelope and stops its oscillator', () => {
    const before = created.length;
    sfxJump(); sfxAirJump(); sfxLanding(); sfxLine(); sfxPower(); sfxDeath();
    for (const o of created.slice(before)) {
      const g = o.connections[0];
      expect(g.gain.sets.length).toBe(1);
      expect(g.gain.ramps.length).toBe(1);
      expect(g.gain.ramps[0].v).toBeLessThan(0.01); // decays to ~silence
      expect(o.stopCalls).toBe(1); // no leaked oscillators
    }
  });
});

describe('mute toggle', () => {
  // Reset shared module state so each test starts from a known baseline,
  // independent of test execution order.
  beforeEach(() => {
    localStorage.removeItem('pf-muted');
    if (isMuted()) toggleMute();
  });

  test('starts unmuted', () => {
    expect(isMuted()).toBe(false);
  });

  test('toggleMute silences tones while muted, restores them when unmuted', () => {
    const ctx = contexts[0];
    ctx.state = 'running';
    toggleMute();
    expect(isMuted()).toBe(true);

    const before = created.length;
    sfxJump(); sfxLine();
    expect(created.length).toBe(before); // muted: nothing scheduled

    toggleMute();
    expect(isMuted()).toBe(false);
    sfxJump();
    expect(created.length).toBe(before + 1); // unmuted: plays again
  });

  test('mute state persists to localStorage', () => {
    toggleMute();
    expect(localStorage.getItem('pf-muted')).toBe('1');
    toggleMute();
    expect(localStorage.getItem('pf-muted')).toBe('0');
  });

  test('starts muted when a muted preference was persisted (loadMute)', async () => {
    localStorage.setItem('pf-muted', '1');
    try {
      // The query string makes Vite treat this as a distinct module, so it
      // is re-evaluated from scratch and its top-level loadMute() runs
      // against the seeded localStorage, like a fresh page load.
      const fresh = await import('../js/sound.js?load-mute-test');
      expect(fresh.isMuted()).toBe(true);
    } finally {
      localStorage.removeItem('pf-muted');
    }
  });
});
