// ─── Tutorial (one-time power / double-jump explanation) ────
import { elTutorial, elTutorialHint } from './dom.js';

/** localStorage key marking the tutorial as already shown. */
const TUTORIAL_KEY = 'platformfall_tutorial_seen';

/** Desktop breakpoint (px): matches style.css `min-width: 1024px`. */
const DESKTOP_MIN_WIDTH = 1024;

/**
 * Sets the "press ... to continue" hint to the control that is actually
 * visible in the current view: the on-screen START button on mobile,
 * or the R key (the restart key on a laptop keyboard) on desktop.
 */
function setHintForView() {
  const desktop = window.innerWidth >= DESKTOP_MIN_WIDTH;
  elTutorialHint.textContent = desktop
    ? 'Press R to continue'
    : 'Press start to continue';
}

/**
 * Shows the one-time tutorial overlay and records that it has been seen.
 *
 * The flag persists in localStorage, so the tutorial appears at most once
 * across all sessions and never again — matching the "one time action"
 * requirement.
 * @returns {boolean} True if the tutorial was shown (first time), false if it was already seen.
 */
export function showTutorial() {
  // Defensive: a stale/mixed PWA shell (old cached index.html served next
  // to the new tutorial module) can leave the overlay elements missing.
  // In that case do NOT show the tutorial — the caller only pauses the
  // game when this returns true, so the simulation keeps running.
  if (!elTutorial || !elTutorialHint) return false;
  try { if (localStorage.getItem(TUTORIAL_KEY) === '1') return false; } catch {}
  setHintForView();
  elTutorial.style.display = 'flex';
  try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch {}
  return true;
}

/**
 * Hides the tutorial overlay (called when the pause ends or the game restarts).
 */
export function hideTutorial() {
  // No-op when the overlay element is missing (stale/mixed PWA shell) so
  // restart() never throws and the game can always restart.
  if (!elTutorial) return;
  elTutorial.style.display = 'none';
}
