/**
 * Scroll primitives for the landing page. Everything here is presentation:
 * scrubbed word reveal, count-up, and a section-progress hook.
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  animate,
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "framer-motion";

/** Progress (0→1) of a tall section while its sticky child is pinned. */
export function useSectionProgress(ref: RefObject<HTMLElement | null>) {
  return useScroll({ target: ref, offset: ["start start", "end end"] }).scrollYProgress;
}

function Word({ word, range, progress, highlight }: { word: string; range: [number, number]; progress: MotionValue<number>; highlight: boolean }) {
  const opacity = useTransform(progress, range, [0.14, 1]);
  return (
    <motion.span style={{ opacity }} className={highlight ? "text-gradient" : undefined}>
      {word}{" "}
    </motion.span>
  );
}

/** Words light up one by one as the pinned section scrolls. */
export function WordReveal({ text, highlight = [], progress, className }: { text: string; highlight?: string[]; progress: MotionValue<number>; className?: string }) {
  const words = text.split(" ");
  const hl = new Set(highlight.map((w) => w.toLowerCase()));
  return (
    <p className={className}>
      {words.map((word, i) => {
        const start = (i / words.length) * 0.8;
        const end = start + 0.8 / words.length + 0.06;
        const clean = word.replace(/[^a-z0-9-]/gi, "").toLowerCase();
        return <Word key={`${word}-${i}`} word={word} range={[start, Math.min(end, 1)]} progress={progress} highlight={hl.has(clean)} />;
      })}
    </p>
  );
}

export function CountUp({ to, suffix = "", duration = 1.6, className }: { to: number; suffix?: string; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -12% 0px" });
  const reduced = useReducedMotion();
  const [value, setValue] = useState(reduced ? to : 0);
  useEffect(() => {
    if (!inView || reduced) return;
    const controls = animate(0, to, { duration, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setValue(Math.round(v)) });
    return () => controls.stop();
  }, [inView, to, duration, reduced]);
  return (
    <span ref={ref} className={className}>
      {value}
      {suffix}
    </span>
  );
}

/** Maps a pinned section's progress to a discrete index (0..count-1). */
export function useStepIndex(progress: MotionValue<number>, count: number) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const update = (p: number) => setIndex(Math.min(count - 1, Math.max(0, Math.floor(p * count))));
    update(progress.get());
    return progress.on("change", update);
  }, [progress, count]);
  return index;
}

/** Scroll the window so a pinned section shows step `index`. */
export function scrollToStep(section: HTMLElement | null, index: number, count: number) {
  if (!section) return;
  const top = section.getBoundingClientRect().top + window.scrollY;
  const distance = section.offsetHeight - window.innerHeight;
  window.scrollTo({ top: top + distance * ((index + 0.5) / count), behavior: "smooth" });
}
