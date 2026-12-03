// Functional (black-box + seam) tests for the game simulation.
import { test, describe, beforeEach, expect } from 'vitest';
import { init, update, restart, state } from '../js/game.js';
import { elCompletions, elAltitude, elDeath, elDComp, elDAlt, elPause, elTutorial } from '../js/dom.js';
import { showTutorial } from '../js/tutorial.js';
import { TUTORIAL_PAUSE_TICKS } from '../js/constants.js';
import { keyPress, keyRelease } from './helpers/setup.js';

/**
 * Simulate one jump press edge: keydown, one frame, keyup.
 * Jump edge-detection latches `jumpPressed` during the frame, so a *second*
 * distinct press (e.g. a double jump) needs one extra frame with the key
 * released first, letting `jumpPressed` return to false.
 */
function tapJump() {
  keyPress('Space');
  update();
  keyRelease('Space');
}

/** Observe the currently-held / released key state on one frame. */
function frame() { update(); }

/**
 * Counts the total number of blocks currently in the bar.
 * @returns {number} The number of filled bar slots.
 */
function countBarBlocks() {
  let n = 0;
  for (const row of state.bar.slots) for (const c of row) if (c) n++;
  return n;
}

describe('game simulation', () => {
  beforeEach(() => { init(); });

  test('init() establishes a valid starting state', () => {
    expect(state.player).toBeTruthy();
    expect(state.player.x).toBe(11);
    expect(state.player.y).toBe(0);        // rests on the ground platform top
    expect(state.player.onGround).toBe(false); // grounded after the first frame's collision
    expect(state.alive).toBe(true);
    expect(state.completions).toBe(0);
    expect(state.power).toBe(0);
    expect(state.platforms[0].ground).toBe(true);
    expect(state.platforms[0].w).toBe(24);
    expect(state.platforms.length).toBeGreaterThan(8);
  });

  test('a ground jump lifts the player and returns them to the ground', () => {
    frame();                                // first frame: collision grounds the player
    expect(state.player.onGround).toBe(true);

    tapJump();
    expect(state.player.onGround).toBe(false);
    expect(state.player.vy).toBeGreaterThan(0);

    let guard = 0;
    while (!state.player.onGround && guard++ < 1000) update();
    expect(state.player.onGround).toBe(true);
    expect(state.maxAlt).toBeGreaterThanOrEqual(6);
  });

  test('horizontal input stays within the map bounds', () => {
    keyPress('ArrowRight');
    for (let i = 0; i < 400 && state.alive; i++) update();
    expect(state.player.x).toBeLessThanOrEqual(23);
    expect(state.player.x).toBeGreaterThanOrEqual(0);

    init();
    keyPress('ArrowLeft');
    for (let i = 0; i < 400 && state.alive; i++) update();
    expect(state.player.x).toBeGreaterThanOrEqual(0);
  });

  test('air jump consumes one power segment only when power > 0', () => {
    frame();                                // settle onto the ground
    tapJump();                              // ground jump
    expect(state.player.onGround).toBe(false);

    frame();                                // release observed -> edge resets
    state.power = 2;
    tapJump();                              // rising edge -> air jump
    expect(state.player.airJump).toBe(true);
    expect(state.power).toBe(1);

    init();
    frame();                                // settle
    tapJump();                              // ground jump
    frame();                                // release observed
    state.power = 0;
    tapJump();                              // rising edge, but no power
    expect(state.player.airJump).toBe(false);
    expect(state.power).toBe(0);
  });

  test('air jump flag resets once the player lands', () => {
    frame();                                // settle onto the ground
    tapJump();                              // ground jump
    frame();                                // release observed
    state.power = 1;
    tapJump();                              // air jump -> airJump true
    expect(state.player.airJump).toBe(true);
    let guard = 0;
    while (!state.player.onGround && guard++ < 1000) update();
    expect(state.player.airJump).toBe(false);
  });

  test('falling off the bottom of the screen kills the player and shows the death screen', () => {
    elDeath.style.display = 'none';
    state.player.y = -11;                   // well below the camera (camera.y = 0)
    state.player.vy = -1;
    update();
    expect(state.alive).toBe(false);
    expect(elDeath.style.display).toBe('flex');
    expect(elDComp.textContent).toContain('Completions:');
    expect(elDAlt.textContent).toContain('altitude:');
  });

  test('HUD reflects altitude updates', () => {
    expect(elCompletions.textContent).toBe('completions: 0');
    expect(elAltitude.textContent).toBe('altitude: 0m');
    state.maxAlt = 42;
    update();
    expect(elAltitude.textContent).toBe('altitude: 42m');
  });

  test('collecting platforms fills the collection bar (functional)', () => {
    expect(countBarBlocks()).toBe(0);

    // Seam: drop the player straight onto the first non-ground platform so
    // lastGroundY points at it. (Driving this via gameplay alone would be
    // flaky: platforms are placed at random x, and without horizontal input
    // the player only collects when one happens to overlap their column.)
    const p = state.platforms.find(pl => !pl.ground);
    state.player.x = p.x + p.w / 2 - 0.5;
    // Chain platforms ascend with a minimum gap of 2, so starting below
    // p.y + 2 guarantees the player lands on p, not a platform above it.
    state.player.y = p.y + 1.5;
    state.player.vy = 0;
    let guard = 0;
    while (!state.player.onGround && guard++ < 200) update();
    expect(state.player.onGround).toBe(true);
    expect(state.lastGroundY).toBe(p.y);

    // Jump off and land again: re-landing collects the platform the player
    // was standing on, dropping its blocks into the bar.
    tapJump();
    guard = 0;
    while (!state.player.onGround && guard++ < 200) update();
    expect(state.player.onGround).toBe(true);
    expect(countBarBlocks()).toBeGreaterThan(0);
  });

  test('restart() hides the death screen and resets the game', () => {
    frame();                                // settle onto the ground
    tapJump();                              // ground jump
    state.player.y = -11;                   // well below the camera (camera.y = 0)
    update();
    expect(state.alive).toBe(false);

    restart();
    expect(elDeath.style.display).toBe('none');
    expect(state.alive).toBe(true);
    expect(state.completions).toBe(0);
    expect(state.player).toBeTruthy();
  });

  test('coyote time: a jump just after leaving a platform edge still fires as a ground jump', () => {
    frame(); // settle on the ground (onGround true, coyote window refreshed)
    // Lift the player just above the ground with a tiny downward velocity so
    // the next tick leaves them airborne (the coyote window stays open).
    state.player.y = 0.5;
    state.player.vy = -0.1;
    update();
    expect(state.player.onGround).toBe(false);

    // Press jump within the coyote window: it must behave as a ground jump —
    // no power spent, air-jump flag untouched.
    tapJump();
    expect(state.player.vy).toBeGreaterThan(0);
    expect(state.player.airJump).toBe(false);
    expect(state.power).toBe(0);
  });

  test('P toggles the pause with the PAUSED overlay', () => {
    frame();                                // settle onto the ground
    keyPress('KeyP');
    frame();                                // rising edge -> pause
    expect(state.paused).toBe(true);
    expect(elPause.style.display).toBe('flex');

    // While paused the simulation is frozen.
    const y = state.player.y;
    frame();
    expect(state.player.y).toBe(y);

    keyRelease('KeyP');
    frame();                                // release observed -> latch resets
    keyPress('KeyP');
    frame();                                // next rising edge -> resume
    expect(state.paused).toBe(false);
    expect(elPause.style.display).toBe('none');
    keyRelease('KeyP');
  });

  test('holding P down toggles the pause only once (no auto-repeat toggling)', () => {
    frame();
    keyPress('KeyP');
    for (let i = 0; i < 10; i++) frame();  // key auto-repeat: same key still held
    expect(state.paused).toBe(true);
    keyRelease('KeyP');
  });

  test('P does not interfere with the one-time tutorial pause (pauseTicks path)', () => {
    // Seam: enter the tutorial-paused state directly (overlay + countdown).
    showTutorial();
    state.paused = true;
    state.pauseTicks = TUTORIAL_PAUSE_TICKS;

    keyPress('KeyP');                       // pressed while the countdown runs
    for (let i = 0; i < TUTORIAL_PAUSE_TICKS; i++) update();
    expect(state.paused).toBe(false);       // countdown ended exactly as before
    expect(elTutorial.style.display).toBe('none');

    // The held P produced no toggle; releasing + pressing again works now.
    keyRelease('KeyP');
    frame();                                // release observed -> latch resets
    keyPress('KeyP');
    frame();
    expect(state.paused).toBe(true);
    expect(elPause.style.display).toBe('flex');
    keyRelease('KeyP');
  });

  test('P has no effect after death', () => {
    elDeath.style.display = 'none';
    state.player.y = -11;                   // well below the camera (camera.y = 0)
    state.player.vy = -1;
    update();
    expect(state.alive).toBe(false);

    keyPress('KeyP');
    frame();
    expect(state.paused).toBe(false);
    expect(elPause.style.display).toBe('none');
    keyRelease('KeyP');
  });

  test('the start control resumes a manual pause (existing behaviour kept)', () => {
    frame();
    keyPress('KeyP');
    frame();
    expect(state.paused).toBe(true);
    keyRelease('KeyP');

    keyPress('KeyR');
    frame();
    expect(state.paused).toBe(false);
    expect(elPause.style.display).toBe('none');
    keyRelease('KeyR');
  });

  test('restart() clears a manual pause and hides the overlay', () => {
    frame();
    keyPress('KeyP');
    frame();
    expect(state.paused).toBe(true);
    keyRelease('KeyP');

    restart();
    expect(state.paused).toBe(false);
    expect(elPause.style.display).toBe('none');
  });

  test('jump buffering: a press a few ticks before landing fires a ground jump on landing', () => {
    frame(); // settle on the ground
    // Force the player airborne and let the coyote window expire so the next
    // press can only be buffered (airborne, no power). Rising keeps them clear
    // of the ground platform while the 3-tick coyote window decays.
    state.player.onGround = false;
    state.player.y = 0.7;
    state.player.vy = 0.5;
    for (let i = 0; i < 4; i++) update();
    expect(state.player.onGround).toBe(false);

    // Now sit just above the ground, falling, with no power. The gap is
    // sized so the player lands ~2 ticks after the press — while the buffer
    // (3 ticks) is still alive.
    state.player.y = 0.7;
    state.player.vy = -0.1;
    state.power = 0;

    // Press jump just before landing: airborne + no power, so it is buffered
    // (no immediate jump).
    tapJump();
    expect(state.player.vy).toBeLessThanOrEqual(0);
    expect(state.player.airJump).toBe(false);

    // Let the player land: the buffered press should fire a ground jump the
    // moment they touch down.
    let jumped = false;
    for (let i = 0; i < 20 && !jumped; i++) {
      update();
      if (state.player.vy > 0) jumped = true;
    }
    expect(jumped).toBe(true);
    expect(state.player.airJump).toBe(false);
    expect(state.power).toBe(0);
  });
});
