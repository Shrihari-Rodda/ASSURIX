/**
 * Feedback primitives: skeletons (luminance sweep, never spinner-only),
 * bounded progress, empty / error / retry states, the animated copy control,
 * and the provenance tags: SYNTHETIC FIXTURE, DEMO MODE, Planned,
 * "backend endpoint not confirmed", "AI-generated".
 */
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, CircleSlash2, CloudOff, Construction, Copy, FlaskConical, PlugZap, RotateCcw, Sparkles, TriangleAlert } from "lucide-react";
import { cn } from "@/utils/cn";
import { spring } from "@/utils/motion";
import { ApiError, EndpointUnconfirmedError } from "@/types";
import { Button } from "./button";

/* ---------------- skeleton ---------------- */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton-sweep rounded-[3px]", className)} aria-hidden />;
}

export function SkeletonTable({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="flex flex-col" role="status" aria-label="Loading data">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 border-b border-hairline px-4 py-3">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={cn("h-3.5", c === 0 ? "w-16" : c === 1 ? "flex-1" : "w-20")} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="flex flex-col" role="status" aria-label="Loading page">
      <div className="px-8 pb-6 pt-6">
        <Skeleton className="mb-3 h-3 w-24" />
        <Skeleton className="h-9 w-80" />
      </div>
      <div className="grid grid-cols-2 gap-px border-t border-hairline md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="m-6 h-14 rounded-[4px]" />
        ))}
      </div>
      <SkeletonTable rows={5} cols={5} />
    </div>
  );
}

/* ---------------- progress ---------------- */

export function ProgressBar({ percent, label }: { percent: number | null; label?: string }) {
  const indeterminate = percent === null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-2xs text-ink-muted">{label}</span>
        <span className="font-mono text-2xs text-ink tnum">{indeterminate ? "progress not reported" : `${Math.round(percent!)}%`}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined} aria-valuetext={indeterminate ? "progress not reported" : undefined}>
        {indeterminate ? (
          <div className="skeleton-sweep h-full w-full !bg-transparent after:!bg-[linear-gradient(90deg,transparent,rgba(34,211,238,0.45),transparent)]" />
        ) : (
          <motion.div className="h-full rounded-full bg-accent" initial={{ width: 0 }} animate={{ width: `${Math.min(100, Math.max(0, percent!))}%` }} transition={spring.snappy} />
        )}
      </div>
    </div>
  );
}

/* ---------------- empty / error ---------------- */

export function EmptyState({ icon: Icon = CircleSlash2, title, detail, action }: { icon?: typeof CircleSlash2; title: string; detail?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <div className="rounded-[6px] border border-hairline bg-surface-1 p-3">
        <Icon size={20} className="text-ink-muted" aria-hidden />
      </div>
      <div>
        <p className="font-display text-sm font-medium text-ink">{title}</p>
        {detail ? <p className="mx-auto mt-1 max-w-md text-2xs leading-relaxed text-ink-muted">{detail}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function describeError(err: unknown): { title: string; detail?: string; status: number | null } {
  if (err instanceof ApiError) return { title: err.title, detail: err.detail, status: err.status };
  if (err instanceof Error) return { title: "Unexpected error", detail: err.message, status: null };
  return { title: "Unknown error", status: null };
}

export function isUnconfirmed(err: unknown): boolean {
  return err instanceof EndpointUnconfirmedError || (err instanceof ApiError && err.status === 501);
}

/** Inline error with retry; unconfirmed backend routes get a distinct, calmer panel. */
export function ErrorPanel({ error, retry, context }: { error: unknown; retry?: () => void; context?: string }) {
  const { title, detail } = describeError(error);
  if (isUnconfirmed(error)) {
    return (
      <div className="flex items-start gap-3 rounded-[4px] border border-hairline bg-surface-1 px-4 py-3" role="note">
        <Construction size={15} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden />
        <div className="min-w-0">
          <p className="text-xs font-medium text-ink">Backend endpoint not confirmed</p>
          <p className="mt-0.5 font-mono text-2xs leading-relaxed text-ink-muted">{detail ?? title}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3 rounded-[4px] border border-critical/30 bg-critical/5 px-4 py-3" role="alert">
      <CloudOff size={15} className="mt-0.5 shrink-0 text-critical" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-ink">{title}</p>
        {detail ? <p className="mt-0.5 break-words font-mono text-2xs leading-relaxed text-ink-muted">{detail}</p> : null}
        {context ? <p className="mt-1 text-2xs text-ink-muted">While loading: {context}</p> : null}
      </div>
      {retry ? (
        <Button size="sm" variant="secondary" onClick={retry}>
          <RotateCcw size={12} aria-hidden /> Retry
        </Button>
      ) : null}
    </div>
  );
}

/** Neutral advisory block used for warnings and scope notes. */
export function Notice({ children, tone = "neutral", className }: { children: React.ReactNode; tone?: "neutral" | "warn" | "info"; className?: string }) {
  const Icon = tone === "warn" ? TriangleAlert : CircleSlash2;
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-[4px] border px-4 py-3 text-2xs leading-relaxed",
        tone === "warn" ? "border-medium/35 bg-medium/5 text-ink" : tone === "info" ? "border-accent/30 bg-accent/5 text-ink" : "border-hairline bg-surface-1 text-ink-muted",
        className,
      )}
      role="note"
    >
      <Icon size={14} className={cn("mt-0.5 shrink-0", tone === "warn" ? "text-medium" : "text-ink-muted")} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/* ---------------- copy control (icon morphs to check) ---------------- */

export function CopyButton({ value, label, className, size = 12 }: { value: string; label?: string; className?: string; size?: number }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(value);
      ok = true;
    } catch {
      ok = false;
    }
    setState(ok ? "copied" : "failed");
    timer.current = window.setTimeout(() => setState("idle"), 1400);
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label ? `${label} — copy` : "Copy to clipboard"}
      title={state === "failed" ? "Clipboard unavailable in this browser" : undefined}
      className={cn("inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-mono text-2xs text-ink-muted transition-colors hover:bg-slate-100 dark:hover:bg-surface-2 hover:text-ink", className)}
    >
      <motion.span key={state} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.snappy} className="inline-flex">
        {state === "copied" ? <Check size={size} className="text-success" aria-hidden /> : state === "failed" ? <CircleSlash2 size={size} className="text-medium" aria-hidden /> : <Copy size={size} aria-hidden />}
      </motion.span>
      {label ? <span>{state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : label}</span> : null}
    </button>
  );
}

/* ---------------- provenance tags ---------------- */

export function SyntheticTag({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-[3px] border border-medium/45 bg-medium/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-medium", className)}>
      <FlaskConical size={10} aria-hidden />
      Synthetic fixture
    </span>
  );
}

export function AiTag({ className, label = "AI-generated" }: { className?: string; label?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-[3px] border border-ai/45 bg-ai/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#C4B5FD]", className)}>
      <Sparkles size={10} aria-hidden />
      {label}
    </span>
  );
}

/** Shown inside views backed by a route the backend has not confirmed. */
export function PlannedBanner({ what }: { what: string }) {
  return (
    <Notice>
      <span className="font-medium text-ink">Planned.</span> {what} The backend route is not confirmed yet; this view lights up when it ships.
    </Notice>
  );
}

export function DemoTag({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-[3px] border border-accent/45 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-accent", className)}>
      <PlugZap size={10} aria-hidden />
      Demo mode
    </span>
  );
}
