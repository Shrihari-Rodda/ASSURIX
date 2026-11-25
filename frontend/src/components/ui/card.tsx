/**
 * Card surface (spec §3.2): hairline border + specular top edge + inner
 * shadow; hover lifts 2px with a severity-tinted volumetric glow and a
 * cursor-reactive spotlight driven by CSS vars updated in rAF.
 */
import { forwardRef, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/utils/cn";

export type CardProps = Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd"
> & {
  /** Severity tint for hover glow: critical | high | medium | low | success */
  tone?: string | null;
  interactive?: boolean;
};

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { className, tone, interactive = true, children, ...rest },
  ref,
) {
  const inner = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = inner.current;
    if (!el || reduced) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
  };

  return (
    <motion.div
      ref={(node) => {
        inner.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      }}
      data-severity={tone ?? undefined}
      onPointerMove={onPointerMove}
      whileHover={interactive && !reduced ? { y: -4, scale: 1.008 } : undefined}
      transition={{ type: "spring", stiffness: 460, damping: 28, mass: 0.6 }}
      className={cn(
        "surface-card spotlight rounded-2xl",
        interactive && "transition-[shadow,border-color] duration-200 hover:shadow-lg hover:border-slate-300 dark:hover:border-hairline cursor-pointer",
        className,
      )}
      {...rest}
    >
      {children}
    </motion.div>
  );
});
