/**
 * Tunable configuration for the Assurix autoplay cinematic hero.
 */

export const HERO_COLORS = {
  bg: "#000000",
  bgDeep: "#02040a",
  blueCore: "#2f7bff",
  blueGlow: "#4aa3ff",
  blueRing: "#3b82ff",
  haze: "#0b1a3d",
  text: "#ffffff",
  accentCyan: "#38d6ff",
  glassBg: "rgba(10, 12, 18, 0.85)",
  glassBorder: "rgba(255, 255, 255, 0.12)",
} as const;

export const PHASE_SECONDS = {
  A: 5,
  B: 5,
  C: 5.5,
  D: 4.5,
} as const;

export const TOTAL_HERO_SECONDS =
  PHASE_SECONDS.A + PHASE_SECONDS.B + PHASE_SECONDS.C + PHASE_SECONDS.D;

export const HERO_PHASES = {
  A: { start: 0, end: PHASE_SECONDS.A / TOTAL_HERO_SECONDS },
  B: {
    start: PHASE_SECONDS.A / TOTAL_HERO_SECONDS,
    end: (PHASE_SECONDS.A + PHASE_SECONDS.B) / TOTAL_HERO_SECONDS,
  },
  C: {
    start: (PHASE_SECONDS.A + PHASE_SECONDS.B) / TOTAL_HERO_SECONDS,
    end:
      (PHASE_SECONDS.A + PHASE_SECONDS.B + PHASE_SECONDS.C) /
      TOTAL_HERO_SECONDS,
  },
  D: {
    start:
      (PHASE_SECONDS.A + PHASE_SECONDS.B + PHASE_SECONDS.C) /
      TOTAL_HERO_SECONDS,
    end: 1.0,
  },
} as const;

export const HERO_COPY = {
  eyebrow: "AUTONOMOUS SECURITY TESTING",
  headlineLine1: "Don't ship on guesses.",
  headlineLine2Prefix: "Ship on ",
  headlineLine2Accent: "proof.",
  subtext:
    "Assurix attacks your app like a real adversary, verifies every exploit with masked, replayable evidence, and turns the result into a deterministic GO / NO-GO release gate for your CI/CD.",
  promptText: "Triage, investigate, and fix threat",
  phaseAChip: "Root cause remediated",
  phaseCChips: ["Gathering context\u2026", "Assembling evidence\u2026"] as const,
  phaseDChips: ["Assigning agents\u2026", "Containing threat\u2026"] as const,
} as const;

export const SHOW_HERO_CARD = true;

export const HERO_CARD = {
  label: "RELEASE GATE",
  title: "GO / NO-GO decided per build \u2014 with evidence attached",
  to: "/app/evidence",
} as const;

/**
 * Replace these generic icon keys with Assurix's integration artwork when ready.
 */
export const TILE_ICONS = [
  "shield",
  "cloud",
  "key",
  "settings",
  "cpu",
  "lock",
  "zap",
  "database",
  "terminal",
  "globe",
  "server",
  "layers",
] as const;

export type TileIconKey = (typeof TILE_ICONS)[number];
