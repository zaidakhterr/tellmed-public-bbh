import { type ComponentType, lazy, useEffect } from "react";

/**
 * The screens that are not part of the first script. The call screen (`Home`, `Entry`) and the
 * frame load with the page; everything here is its own chunk and loads when its route is first
 * shown, or a step earlier through `preloadIntake` and `preloadBody`. vite.config.ts names the
 * same two files (the intake and the clinic portal) to preload them when the page is opened at
 * their address.
 */
const loadIntake = () => import("./patient/Intake.tsx");

/** Fetch the intake screen's script while the patient is still on the call screen. */
export function preloadIntake() {
  whenIdle(() => void loadIntake().catch(ignore));
}

/**
 * Fetch the drawing the body picture opens on (the front skeleton, see `BodyPins`) while the
 * patient reads the greeting. The atlas is imported here, not at the top: its part list is
 * large and belongs to the body picture's chunk.
 */
function preloadBody() {
  whenIdle(
    () =>
      void import("./atlas/manifest.ts").then(({ layerSvg }) => layerSvg("skeleton")).catch(ignore),
  );
}

/** A preload that fails is asked for again when the screen is really shown. */
function ignore() {}

/** After the current screen has painted and the browser has a free moment. */
function whenIdle(run: () => void) {
  if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 300);
}

/**
 * A screen in a chunk of its own. A chunk that can't be fetched usually means the app was
 * updated after this page was loaded (its files have new names), so the page is loaded again,
 * once; the current screen stays until then.
 */
function screen(load: () => Promise<ComponentType>) {
  return lazy(() => load().then((Screen) => ({ default: Screen }), reloadOnce));
}

const reloadedKey = "tellmed.reloaded";

function reloadOnce(error: Error): Promise<never> {
  try {
    const last = Number(sessionStorage.getItem(reloadedKey));

    // Loaded again a moment ago and still failing: the network is down, not the build old.
    if (Date.now() - last < 30_000) throw error;
    sessionStorage.setItem(reloadedKey, String(Date.now()));
  } catch {
    throw error;
  }

  window.location.reload();

  return new Promise(() => {});
}

const IntakeScreen = screen(async () => (await loadIntake()).Intake);

export function Intake() {
  useEffect(preloadBody, []);

  return <IntakeScreen />;
}

export const Clinic = screen(async () => (await import("./clinic/Clinic.tsx")).Clinic);

export const Atlas = screen(async () => (await import("./atlas/Atlas.tsx")).Atlas);

export const BodyPinsDev = screen(
  async () => (await import("./patient/BodyPinsDev.tsx")).BodyPinsDev,
);

export const SignIn = screen(async () => (await import("./patient/SignIn.tsx")).SignIn);

export const DevSlots = screen(async () => (await import("./patient/DevSlots.tsx")).DevSlots);

export const DevVoice = screen(async () => (await import("./voice/DevVoice.tsx")).DevVoice);
