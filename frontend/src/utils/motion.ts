/**
 * ASSURIX motion primitives — spec §4.1.
 * One source of truth. No linear or default easing anywhere.
 * Every consumer must honour prefers-reduced-motion via
 * framer-motion's useReducedMotion() or these reduced fallbacks.
 */
import type { Transition } from "framer-motion";

export const spring = {
  /** Buttons, toggles, tabs. */
  snappy: { type: "spring", stiffness: 520, damping: 38, mass: 0.7 },
  /** Drawers, dialogs, layout morphs. */
  panel: { type: "spring", stiffness: 260, damping: 30, mass: 1 },
  /** Magnetic recoil. */
  magnetic: { type: "spring", stiffness: 180, damping: 14, mass: 0.6 },
} satisfies Record<string, Transition>;

export const ease = {
  out: [0.16, 1, 0.3, 1] as const,
  inOut: [0.76, 0, 0.24, 1] as const,
  snap: [0.2, 0.9, 0.1, 1] as const,
};

export const duration = {
  micro: 0.15,
  ui: 0.3,
  story: 0.9,
};

export const stagger = {
  child: 0.06, // 60ms — spec: 40–70ms
  paletteItem: 0.02, // 20ms — command palette
  line: 0.07, // 70ms — kinetic line reveal
};

/** Reduced-motion replacement for any spring/tween transition. */
export const reducedTransition: Transition = { duration: 0.12, ease: "linear" };

/** Kinetic masked line reveal variants (§4.2). */
export const lineReveal = {
  hidden: { y: "110%" },
  visible: (i: number) => ({
    y: "0%",
    transition: {
      duration: 0.7,
      ease: ease.out,
      delay: i * stagger.line,
    },
  }),
};

/** Verdict clip-path wipe (§4.2 — the app's single loud moment). */
export const verdictWipe = {
  hidden: { clipPath: "inset(0 100% 0 0)" },
  visible: {
    clipPath: "inset(0 0% 0 0)",
    transition: { duration: 0.28, ease: ease.snap },
  },
  exit: {
    clipPath: "inset(0 0 0 100%)",
    transition: { duration: 0.18, ease: ease.inOut },
  },
};

/** Magnetic-button recoil spring. */
export const magneticSpring = spring.magnetic;

/** Common fade/slide for panels and lists. */
export const riseIn = {
  hidden: { opacity: 0, y: 10 },
  visible: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: duration.ui, ease: ease.out, delay: i * stagger.child },
  }),
};

/** Drawer / dialog entrance. */
export const drawerTransition = spring.panel;
