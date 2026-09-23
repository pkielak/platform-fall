// Functional tests for the one-time tutorial (power / double-jump).
//
// The tutorial triggers the first time POWER_PER_LINE lines are completed
// (the moment the player first gains power). It pauses the game for a fixed
// number of ticks; only the start control can cancel it early — and while
// the overlay is shown the start control does NOT restart the game, it
// just dismisses the tutorial and resumes play.
// It is persisted via localStorage so it appears at most once across all
// sessions.
import { test, describe, beforeEach, expect, vi } from 'vitest';
import { init, update, restart, startOrContinue, state } from '../js/game.js';
import { showTutorial, hideTutorial } from '../js/tutorial.js';
import { elTutorial, elTutorialHint } from '../js/dom.js';
import { POWER_PER_LINE, TUTORIAL_PAUSE_TICKS } from '../js/constants.js';
import { keyPress, keyRelease, windowGlobal } from './helpers/setup.js';

/** localStorage key the tutorial module uses (must match js/tutorial.js). */
const TUTORIAL_KEY = 'platformfall_tutorial_seen';

beforeEach(() => {
  localStorage.clear();               // reset the one-time flag
  hideTutorial();
  init();
});

/**
 * Runs the simulation until the tutorial pause has fully elapsed (or a guard
 * trips), so the test can assert the post-pause state.
 */
function runOutPause() {
  let guard = 0;
  while (state.paused && guard++ < TUTORIAL_PAUSE_TICKS * 2) update();
}

describe('tutorial module', () => {
  test('showTutorial shows once and persists the flag', () => {
    expect(elTutorial.style.display).toBe('none');
    expect(showTutorial()).toBe(true);
    expect(elTutorial.style.display).toBe('flex');
    expect(localStorage.getItem(TUTORIAL_KEY)).toBe('1');
    // A second call is a no-op (already seen).
    expect(showTutorial()).toBe(false);
    hideTutorial();
    expect(elTutorial.style.display).toBe('none');
  });

  /**
   * Sets the window width and restores it afterwards.
   * @param {number} width - innerWidth to simulate.
   * @param {() => void} fn - assertions to run under that width.
   */
  function withWidth(width, fn) {
    const original = windowGlobal.innerWidth;
    Object.defineProperty(windowGlobal, 'innerWidth', { value: width, configurable: true });
    try { fn(); } finally {
      Object.defineProperty(windowGlobal, 'innerWidth', { value: original, configurable: true });
    }
  }

  test('hint names the R key in the desktop view', () => {
    withWidth(1280, () => {
      expect(showTutorial()).toBe(true);
      expect(elTutorialHint.textContent).toBe('Press R to continue');
    });
    hideTutorial();
    expect(showTutorial()).toBe(false); // already seen
    expect(elTutorialHint.textContent).toBe('Press R to continue'); // unchanged
  });

  test('hint names the start button in the mobile view', () => {
    withWidth(800, () => {
      expect(showTutorial()).toBe(true);
      expect(elTutorialHint.textContent).toBe('Press start to continue');
    });
    hideTutorial();
  });

  test('hint matches the view width at 1024px (desktop breakpoint)', () => {
    withWidth(1024, () => {
      expect(showTutorial()).toBe(true);
      expect(elTutorialHint.textContent).toBe('Press R to continue');
    });
    hideTutorial();
  });
});

describe('tutorial integration', () => {
  test('completing the first POWER_PER_LINE lines pauses the game and shows the tutorial', () => {
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');

    // Seam: reaching POWER_PER_LINE completions is what banks the first
    // power in gameplay; set it directly so the trigger fires on the next tick.
    state.completions = POWER_PER_LINE;
    update();

    expect(state.paused).toBe(true);
    expect(elTutorial.style.display).toBe('flex');
    expect(state.tutorialChecked).toBe(true);
  });

  test('the simulation is frozen while the tutorial is shown', () => {
    state.completions = POWER_PER_LINE;
    update();                            // triggers the pause at end of tick
    expect(state.paused).toBe(true);
    const y = state.player.y;
    const alt = state.maxAlt;
    update();                            // paused -> early return, no simulation
    expect(state.player.y).toBe(y);
    expect(state.maxAlt).toBe(alt);
    expect(elTutorial.style.display).toBe('flex');
  });

  test('the pause counts down, then resumes and hides the overlay', () => {
    state.completions = POWER_PER_LINE;
    update();
    expect(state.paused).toBe(true);
    expect(state.pauseTicks).toBe(TUTORIAL_PAUSE_TICKS);
    runOutPause();
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');
  });

  test('the tutorial is one-time: it never reappears in a later game', () => {
    state.completions = POWER_PER_LINE;
    update();
    expect(elTutorial.style.display).toBe('flex');
    runOutPause();
    expect(elTutorial.style.display).toBe('none');

    // New game: completions reset, but the localStorage flag persists, so
    // reaching the threshold again must NOT show the tutorial or pause.
    init();
    state.completions = POWER_PER_LINE;
    update();
    expect(state.tutorialChecked).toBe(true);
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');
  });

  test('restart() hides the tutorial overlay', () => {
    state.completions = POWER_PER_LINE;
    update();
    expect(elTutorial.style.display).toBe('flex');
    restart();
    expect(elTutorial.style.display).toBe('none');
    expect(state.paused).toBe(false);
  });

  test('no tutorial before POWER_PER_LINE lines are completed', () => {
    state.completions = POWER_PER_LINE - 1;
    update();
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');
  });
});

describe('tutorial cancel (start control only)', () => {
  /** Triggers the tutorial pause via the completions seam. */
  function triggerPause() {
    state.completions = POWER_PER_LINE;
    update();
    expect(state.paused).toBe(true);
    expect(elTutorial.style.display).toBe('flex');
  }

  /**
   * Presses the start control: the START / Restart buttons are bound to
   * startOrContinue() (see js/main.js), which is also what update() runs
   * for the R key / gamepad Start. That is the only cancel path exercised
   * here.
   */
  function pressStart() {
    startOrContinue();
  }

  test('the start control cancels the pause and hides the overlay', () => {
    triggerPause();
    pressStart();
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');
  });

  test('start does NOT restart the game while the tutorial is shown', () => {
    state.completions = POWER_PER_LINE;
    update();                            // triggers the pause at end of tick
    expect(state.paused).toBe(true);
    const completions = state.completions;
    const maxAlt = state.maxAlt;
    const player = state.player;
    const x = player.x, y = player.y;

    // Button press (startOrContinue) must only dismiss the overlay, not
    // reset progress.
    pressStart();
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');
    expect(state.completions).toBe(completions);
    expect(state.maxAlt).toBe(maxAlt);
    expect(state.player.x).toBe(x);
    expect(state.player.y).toBe(y);

    // A following sim tick runs normally (the game resumed, not reset).
    update();
    expect(state.paused).toBe(false);
  });

  test('other key presses do NOT cancel the pause', () => {
    triggerPause();
    keyPress('KeyX');
    update();
    expect(state.paused).toBe(true);
    expect(elTutorial.style.display).toBe('flex');
    keyRelease('KeyX');
    runOutPause();
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');
  });

  test('movement / jump input does NOT cancel the pause', () => {
    triggerPause();
    keyPress('ArrowLeft');
    keyPress('Space');
    update();
    expect(state.paused).toBe(true);
    expect(elTutorial.style.display).toBe('flex');
    keyRelease('ArrowLeft');
    keyRelease('Space');
    runOutPause();
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');
  });

  test('pointer (mouse/touch button) input does NOT cancel the pause', () => {
    triggerPause();
    windowGlobal.dispatchEvent(new windowGlobal.Event('pointerdown'));
    update();
    expect(state.paused).toBe(true);
    expect(elTutorial.style.display).toBe('flex');
    runOutPause();
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');
  });

  test('R key via update() dismisses the tutorial without restarting', () => {
    triggerPause();
    const completions = state.completions;
    keyPress('KeyR');
    update();
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');
    expect(state.completions).toBe(completions); // no reset -> not a restart
    keyRelease('KeyR');
  });

  test('start still restarts when the tutorial is NOT shown', () => {
    // Sanity: outside the pause the start control keeps its default
    // restart behaviour.
    state.maxAlt = 5;
    startOrContinue();
    expect(state.maxAlt).toBe(0);
    expect(state.completions).toBe(0);
    expect(state.paused).toBe(false);
  });

  test('cancel keeps the one-time flag: the tutorial never reappears', () => {
    triggerPause();
    pressStart();
    expect(localStorage.getItem(TUTORIAL_KEY)).toBe('1');
    // New game: reaching the threshold again must NOT re-show the tutorial.
    init();
    state.completions = POWER_PER_LINE;
    update();
    expect(state.paused).toBe(false);
    expect(elTutorial.style.display).toBe('none');
  });
});

describe('tutorial resilience (stale/mixed PWA shell)', () => {
  /**
   * Simulates the reported mobile crash: an old cached index.html (without
   * the #tutorial element) served next to the new tutorial module, so the
   * module sees null overlay elements. showTutorial() must be a safe no-op
   * (returns false -> the game is NOT paused, nothing throws) and
   * hideTutorial() must not throw (restart() must always complete).
   */
  test('missing overlay elements are handled without throwing or pausing', async () => {
    const box = document.getElementById('tutorial');
    const parent = box.parentNode;
    const next = box.nextSibling;
    box.remove(); // remove #tutorial (and the hint inside it)
    vi.resetModules();
    const { showTutorial, hideTutorial } = await import('../js/tutorial.js');

    expect(showTutorial()).toBe(false); // not shown -> caller does not pause
    expect(localStorage.getItem(TUTORIAL_KEY)).toBeNull(); // one-time flag not consumed
    hideTutorial(); // must not throw on a missing element

    // Restore the original DOM for any later tests.
    parent.insertBefore(box, next);
    vi.resetModules();
  });
});
