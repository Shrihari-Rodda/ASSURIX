/**
 * Magnetic buttons (spec §4.3): pull toward the cursor within a 90px radius
 * beyond the button's edge (max 10px translate), with spring recoil on
 * leave. Disabled on touch devices and for prefers-reduced-motion.
 */
import { useEffect, useRef, useState } from "react";
import { useMotionValue, useSpring, useReducedMotion, type MotionValue } from "framer-motion";
import { magneticSpring } from "@/utils/motion";

const RADIUS = 90;
const MAX_SHIFT = 10;
const FINE_POINTER = "(pointer: fine)";

function useFinePointer(): boolean {
  const [fine, setFine] = useState(() => (typeof window === "undefined" ? false : window.matchMedia(FINE_POINTER).matches));
  useEffect(() => {
    const mq = window.matchMedia(FINE_POINTER);
    const onChange = () => setFine(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return fine;
}

export function useMagnetic(enabled = true): {
  ref: React.RefObject<HTMLButtonElement | null>;
  x: MotionValue<number>;
  y: MotionValue<number>;
  /** Magnetic motion is actually active (fine pointer, motion allowed). */
  active: boolean;
  reduced: boolean | null;
} {
  const ref = useRef<HTMLButtonElement | null>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, magneticSpring);
  const y = useSpring(rawY, magneticSpring);
  const reduced = useReducedMotion();
  const fine = useFinePointer();
  const active = enabled && fine && !reduced;

  useEffect(() => {
    if (!active) {
      rawX.set(0);
      rawY.set(0);
      return;
    }
    let frame = 0;
    let last: PointerEvent | null = null;

    const apply = () => {
      frame = 0;
      const el = ref.current;
      if (!el || !last) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = last.clientX - cx;
      const dy = last.clientY - cy;
      // Distance from the pointer to the button's edge (0 while inside it).
      const edgeX = Math.max(Math.abs(dx) - rect.width / 2, 0);
      const edgeY = Math.max(Math.abs(dy) - rect.height / 2, 0);
      const distance = Math.hypot(edgeX, edgeY);
      if (distance >= RADIUS || (dx === 0 && dy === 0)) {
        rawX.set(0);
        rawY.set(0);
        return;
      }
      const magnitude = Math.hypot(dx, dy);
      const pull = 1 - distance / RADIUS;
      const shift = MAX_SHIFT * pull * 0.8;
      rawX.set((dx / magnitude) * shift);
      rawY.set((dy / magnitude) * shift);
    };

    const onMove = (e: PointerEvent) => {
      last = e;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      last = null;
      rawX.set(0);
      rawY.set(0);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [active, rawX, rawY]);

  return { ref, x, y, active, reduced };
}
