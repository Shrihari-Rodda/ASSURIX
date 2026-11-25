/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  /** "1" forces DEMO MODE (synthetic fixtures, visibly flagged). */
  readonly VITE_DEMO_MODE?: string;
  /** Polling interval for the live scan monitor in real mode. */
  readonly VITE_SCAN_POLL_MS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
