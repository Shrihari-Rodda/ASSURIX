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
    "btn-glow text-white font-semibold border-0 active:scale-[0.98] disabled:opacity-50 disabled:shadow-none",
  secondary:
    "bg-surface-2/60 text-ink font-medium border border-white/10 hover:bg-surface-2 hover:border-accent/45 active:scale-[0.98]",
  ghost:
    "bg-transparent text-ink-muted hover:text-ink hover:bg-surface-2 border border-transparent hover:border-hairline active:scale-[0.98]",
  danger:
    "bg-critical/10 text-critical font-medium border border-critical/30 hover:bg-critical/15 active:scale-[0.98]",
  ai:
    "bg-ai/10 text-ai font-medium border border-ai/30 hover:bg-ai/15 active:scale-[0.98]",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-2xs gap-1.5 rounded-full",
  md: "h-10 px-5 text-[13px] gap-2 rounded-full",
  lg: "h-12 px-7 text-sm gap-2.5 rounded-full",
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
        iconOnly && (size === "sm" ? "w-9 px-0" : size === "md" ? "w-10 px-0" : "w-12 px-0"),
        className,
      )}
      {...rest}
    >
      {loading && <LoaderCircle size={size === "sm" ? 12 : 14} className="animate-spin" aria-hidden />}
      {children}
    </motion.button>
  );
});
