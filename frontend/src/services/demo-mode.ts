/**
 * DEMO MODE switch (spec item 32: "no silent mock fallback").
 *
 * The mock service never activates on its own: it runs only when
 *   1) VITE_DEMO_MODE=1 at build/dev time, or
 *   2) the user explicitly toggles the visible DEMO MODE switch in the app
 *      shell (persisted in localStorage).
 * The shell shows a persistent indicator while it is active.
 */

export const SYNTHETIC_FIXTURE = "SYNTHETIC FIXTURE";

const STORAGE_KEY = "assurix.demo-mode";

function envForced(): boolean {
  return import.meta.env.VITE_DEMO_MODE === "1";
}

export function isDemoMode(): boolean {
  if (envForced()) return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function isDemoModeLocked(): boolean {
  return envForced();
}

/** Toggle demo mode; reloads so every query cache re-initialises honestly. */
export function setDemoMode(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.setItem(STORAGE_KEY, "1");
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
  window.location.reload();
}
