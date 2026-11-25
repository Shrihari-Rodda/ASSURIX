/**
 * Restyled buttons (spec item 05). Primary CTAs are magnetic (spec §4.3);
 * the pressed state scales 0.98 with spring.snappy and flashes luminance.
 */
import { forwardRef, useRef } from "react";
import { motion } from "framer-motion";
import { LoaderCircle } from "lucide-react";
import { cn } from "@/utils/cn";
import { spring } from "@/utils/motion";
import { useMagnetic } from "@/hooks/use-magnetic";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "ai";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd"
> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  magnetic?: boolean;
  iconOnly?: boolean;
};

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "relative bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-500 text-white font-medium shadow-[0_4px_16px_rgba(37,99,235,0.35),inset_0_1px_1px_rgba(255,255,255,0.45)] border border-white/25 backdrop-blur-md hover:shadow-[0_6px_22px_rgba(37,99,235,0.45)] hover:brightness-105 active:scale-[0.98] disabled:opacity-50 disabled:shadow-none",
  secondary:
    "bg-white/80 dark:bg-white/[0.08] text-slate-800 dark:text-slate-100 font-medium border border-slate-200/95 dark:border-white/15 backdrop-blur-xl shadow-[0_2px_10px_rgba(0,0,0,0.05),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] hover:bg-white/95 dark:hover:bg-white/[0.14] hover:border-slate-300 dark:hover:border-white/25 hover:shadow-[0_4px_16px_rgba(0,0,0,0.08)] active:scale-[0.98]",
  ghost:
    "bg-transparent text-ink-muted hover:text-ink hover:bg-white/70 dark:hover:bg-white/[0.08] hover:border-slate-200/80 dark:hover:border-white/15 border border-transparent hover:shadow-xs backdrop-blur-md active:scale-[0.98]",
  danger:
    "bg-red-50/80 dark:bg-red-500/15 text-red-600 dark:text-red-400 font-medium border border-red-200 dark:border-red-500/30 backdrop-blur-md shadow-[0_2px_10px_rgba(239,68,68,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] hover:bg-red-100/80 dark:hover:bg-red-500/25 active:scale-[0.98]",
  ai:
    "bg-purple-50/80 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 font-medium border border-purple-200 dark:border-purple-500/30 backdrop-blur-md shadow-[0_2px_10px_rgba(168,85,247,0.15),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] hover:bg-purple-100/80 dark:hover:bg-purple-500/25 active:scale-[0.98]",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-2xs gap-1.5 rounded-lg",
  md: "h-9.5 px-4 text-xs gap-2 rounded-xl",
  lg: "h-11 px-6 text-sm gap-2.5 rounded-xl",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading, magnetic = false, iconOnly = false, className, children, disabled, type = "button", ...rest },
  forwardedRef,
) {
  const inner = useRef<HTMLButtonElement | null>(null);
  const mag = useMagnetic(magnetic && variant === "primary" && !disabled && !loading);
  const setRef = (node: HTMLButtonElement | null) => {
    inner.current = node;
    if (typeof forwardedRef === "function") forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };

  return (
    <motion.button
      ref={setRef}
      type={type}
      disabled={disabled || loading}
      whileTap={mag.reduced ? undefined : { scale: 0.98 }}
      transition={spring.snappy}
      style={mag.active ? { x: mag.x, y: mag.y } : undefined}
      aria-busy={loading || undefined}
      className={cn(
        "relative inline-flex select-none items-center justify-center font-sans whitespace-nowrap outline-none",
        "transition-[all] duration-200 ease-out",
        "disabled:cursor-not-allowed disabled:opacity-50",
        VARIANTS[variant],
        SIZES[size],
        iconOnly && (size === "sm" ? "w-8 px-0" : size === "md" ? "w-9.5 px-0" : "w-11 px-0"),
        className,
      )}
      {...rest}
    >
      {loading && <LoaderCircle size={size === "sm" ? 12 : 14} className="animate-spin" aria-hidden />}
      {children}
    </motion.button>
  );
});
