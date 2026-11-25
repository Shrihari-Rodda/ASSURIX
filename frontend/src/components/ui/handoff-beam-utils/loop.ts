import { useEffect, useRef, type RefObject } from "react";

export function useVisibleLoop(
  ref: RefObject<HTMLElement | null>,
  frame: (dt: number) => void,
  opts?: { fpsCap?: number },
) {
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const fpsCap = opts?.fpsCap ?? 0;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;

    let visible = true;
    let rafId = 0;
    let last = performance.now();
    let accum = 0;
    const minInterval = fpsCap > 0 ? 1 / fpsCap : 0;

    const tick = (now: number) => {
      if (!visible) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (minInterval > 0) {
        accum += dt;
        if (accum >= minInterval) {
          frameRef.current(accum);
          accum = 0;
        }
      } else {
        frameRef.current(dt);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (rafId) return;
      last = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const stop = () => {
      if (!rafId) return;
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    };

    let io: IntersectionObserver | null = null;
    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver((entries) => {
        visible = entries.some((e) => e.isIntersecting);
        if (visible) start();
        else stop();
      });
      io.observe(el);
    }
    start();

    return () => {
      stop();
      io?.disconnect();
    };
  }, [ref, fpsCap]);
}
