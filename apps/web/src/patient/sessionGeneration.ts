/**
 * Which patient session this tab's answers belong to. Every load notes the generation it was
 * sent in, and its answer is shown only while that is still the current one: a sign-out here, or
 * one in another tab of this browser (it writes `sessionKey`), starts a new generation, so an
 * answer requested for the old session never reaches the screen. A sign-in through a link is a
 * full page load, a new generation by itself; it tells the other tabs too. The counter is pure
 * and unit-tested.
 */
let generation = 0;

/** The localStorage key a sign-in or sign-out writes, so the browser's other tabs hear of it. */
export const sessionKey = "tellmed.patient-session";

export function sessionGeneration(): number {
  return generation;
}

export function sessionChanged(): void {
  generation += 1;
}

export function isCurrentSession(started: number): boolean {
  return started === generation;
}

/** Tells the browser's other tabs that the patient session changed (they listen for `sessionKey`). */
export function tellOtherTabs(): void {
  try {
    localStorage.setItem(sessionKey, String(Date.now()));
  } catch {
    // Storage blocked: the other tabs show their screen until they load again.
  }
}
