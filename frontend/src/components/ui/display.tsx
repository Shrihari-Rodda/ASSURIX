/**
 * Display primitives: severity/status chips (always icon + text — never
 * colour alone), KPI numerals, editorial section headers, the kinetic
 * release-gate verdict, and animated counters.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Check, CircleCheck, CircleDashed, CircleHelp, CircleMinus, CircleSlash, CircleX, Hourglass,
  LoaderCircle, OctagonX, ShieldAlert, ShieldQuestion, ShieldX, TriangleAlert, XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/utils/cn";
import { ease, reducedTransition, spring } from "@/utils/motion";
import { formatDuration } from "@/utils/format";
import type { CoverageStatus, FindingStatus, GateState, ScanStatus, Severity } from "@/types";

/* ---------------- severity ---------------- */

export const SEVERITY_META: Record<Severity, { text: string; icon: LucideIcon }> = {
  Critical: { text: "text-critical", icon: OctagonX },
  High: { text: "text-high", icon: ShieldAlert },
  Medium: { text: "text-medium", icon: TriangleAlert },
  Low: { text: "text-low", icon: ShieldQuestion },
  Info: { text: "text-ink-muted", icon: CircleHelp },
};

export function SeverityChip({ severity, size = "md" }: { severity: Severity; size?: "sm" | "md" }) {
  const meta = SEVERITY_META[severity] ?? SEVERITY_META.Info;
  const Icon = meta.icon;
  return (
    <span className={cn("chip-tone inline-flex items-center gap-1.5 rounded-full font-mono uppercase tracking-[0.08em]", meta.text, size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-2xs")}>
      <Icon size={size === "sm" ? 11 : 13} aria-hidden />
      {severity}
    </span>
  );
}

/* ---------------- test / coverage status ---------------- */

const STATUS_META: Record<CoverageStatus, { label: string; text: string; icon: LucideIcon }> = {
  passed: { label: "Passed", text: "text-success", icon: Check },
  failed: { label: "Failed", text: "text-critical", icon: XCircle },
  partial: { label: "Partial", text: "text-medium", icon: CircleMinus },
  not_tested: { label: "Not tested", text: "text-ink-muted", icon: CircleSlash },
  not_applicable: { label: "N/A", text: "text-ink-muted", icon: CircleDashed },
};

const TEST_EXTRA: Partial<Record<FindingStatus, { label: string; text: string; icon: LucideIcon }>> = {
  error: { label: "Error", text: "text-high", icon: CircleX },
};

export function StatusChip({ status, size = "md" }: { status: CoverageStatus | FindingStatus; size?: "sm" | "md" }) {
  const meta = (status in TEST_EXTRA ? TEST_EXTRA[status as FindingStatus] : undefined) ?? STATUS_META[status as CoverageStatus] ?? STATUS_META.not_tested;
  const Icon = meta.icon;
  return (
    <span className={cn("chip-tone inline-flex items-center gap-1.5 rounded-full font-mono uppercase tracking-[0.08em]", meta.text, size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-2xs")}>
      <Icon size={size === "sm" ? 11 : 13} aria-hidden />
      {meta.label}
    </span>
  );
}

const SCAN_STATUS: Record<ScanStatus, { label: string; text: string; icon: LucideIcon; spin?: boolean }> = {
  queued: { label: "Queued", text: "text-ink-muted", icon: Hourglass },
  running: { label: "Running", text: "text-accent", icon: LoaderCircle, spin: true },
  completed: { label: "Completed", text: "text-success", icon: CircleCheck },
  failed: { label: "Failed", text: "text-critical", icon: CircleX },
  cancelled: { label: "Cancelled", text: "text-ink-muted", icon: CircleSlash },
};

export function ScanStatusChip({ status }: { status: ScanStatus }) {
  const meta = SCAN_STATUS[status] ?? SCAN_STATUS.queued;
  const Icon = meta.icon;
  return (
    <span className={cn("chip-tone inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-2xs uppercase tracking-[0.08em]", meta.text)}>
      <Icon size={12} className={meta.spin ? "animate-spin" : undefined} aria-hidden />
      {meta.label}
    </span>
  );
}

/* ---------------- release gate ---------------- */

export const GATE_META: Record<GateState, { word: string; text: string; icon: LucideIcon; note: string }> = {
  approved: { word: "APPROVED", text: "text-success", icon: CircleCheck, note: "Authoritative backend decision: GO" },
  blocked: { word: "BLOCKED", text: "text-critical", icon: ShieldX, note: "Authoritative backend decision: NO-GO" },
  pending: { word: "PENDING", text: "text-medium", icon: Hourglass, note: "No authoritative decision yet — this is not an approval" },
  error: { word: "ERROR", text: "text-high", icon: CircleX, note: "The decision could not be verified — failing closed" },
};

/** The app's single loud moment: hard-edged clip-path wipe + 1px ring pulse (§4.2). */
export function Verdict({ state, size = "hero", pulse = true }: { state: GateState; size?: "hero" | "section"; pulse?: boolean }) {
  const reduced = useReducedMotion();
  const meta = GATE_META[state];
  const Icon = meta.icon;
  return (
    <span className="flex max-w-full items-center overflow-hidden py-1">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={state}
          role="status"
          aria-label={`Release ${meta.word.toLowerCase()} — ${meta.note}`}
          initial={reduced ? { opacity: 0 } : { scale: 0.88, opacity: 0, filter: "blur(4px)" }}
          animate={reduced ? { opacity: 1 } : { scale: 1, opacity: 1, filter: "blur(0px)" }}
          exit={reduced ? { opacity: 0 } : { scale: 0.94, opacity: 0 }}
          transition={{ type: "spring", stiffness: 450, damping: 22 }}
          className={cn(
            "verdict-pulse relative inline-flex max-w-full items-center gap-3 font-display font-semibold uppercase leading-none truncate",
            meta.text,
            size === "hero" ? "text-4xl sm:text-5xl md:text-6xl tracking-[-0.04em]" : "text-xl sm:text-2xl tracking-tight",
          )}
          data-pulse={pulse && !reduced && (state === "blocked" || state === "approved") ? "true" : undefined}
        >
          <span>{meta.word}</span>
          <motion.span
            initial={reduced ? undefined : { rotate: -30, scale: 0.6 }}
            animate={reduced ? undefined : { rotate: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 500, damping: 20, delay: 0.05 }}
            className="shrink-0"
          >
            <Icon size={size === "hero" ? 40 : 22} strokeWidth={2.25} aria-hidden />
          </motion.span>
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function GateBadge({ state }: { state: GateState }) {
  const meta = GATE_META[state];
  const Icon = meta.icon;
  return (
    <span className={cn("chip-tone inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-2xs uppercase tracking-[0.08em]", meta.text)}>
      <Icon size={12} aria-hidden />
      {meta.word}
    </span>
  );
}

/* ---------------- KPIs ---------------- */

export function Kpi({ label, value, tone, sub }: { label: string; value: React.ReactNode; tone?: string; sub?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-6 py-5">
      <span className="micro-label">{label}</span>
      <span className={cn("font-display text-3xl font-bold leading-none tnum", tone ?? "text-ink")}>{value}</span>
      {sub ? <span className="text-[11px] text-ink-muted tnum">{sub}</span> : null}
    </div>
  );
}

/** Number roll driven by real values only (spec §4.2). */
export function AnimatedNumber({ value, className }: { value: number; className?: string }) {
  const reduced = useReducedMotion();
  return (
    <span className={cn("relative inline-block overflow-hidden align-bottom", className)} aria-live="off">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={reduced ? { opacity: 0 } : { y: "60%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={reduced ? { opacity: 0 } : { y: "-60%", opacity: 0 }}
          transition={reduced ? reducedTransition : spring.snappy}
          className="inline-block tnum"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* ---------------- editorial chrome ---------------- */

export function SectionHeader({ index, title, hint, actions }: { index: string; title: string; hint?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="relative mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-display text-[11px] font-medium uppercase tracking-[0.16em] text-accent">{index}</span>
        <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink">{title}</h2>
        {hint ? <span className="text-2xs text-ink-muted">{hint}</span> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Kinetic masked line reveal for page titles (§4.2). */
export function RevealTitle({ lines, className, as: Tag = "h1" }: { lines: string[]; className?: string; as?: "h1" | "h2" }) {
  const reduced = useReducedMotion();
  return (
    <Tag className={cn("font-display font-semibold leading-[1.02] tracking-[-0.035em] text-ink", className)}>
      {lines.map((line, i) => (
        <span key={line + i} className="line-mask">
          <motion.span
            className="block"
            initial={reduced ? { opacity: 0 } : { y: "110%" }}
            animate={reduced ? { opacity: 1, transition: reducedTransition } : { y: "0%" }}
            transition={{ duration: 0.7, ease: ease.out, delay: i * 0.07 }}
          >
            {line}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}

/** Live elapsed time for the scan monitor. */
export function Elapsed({ from, running }: { from: string | null; running: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  const start = from ? Date.parse(from) : Number.NaN;
  return <span className="font-mono tnum">{Number.isNaN(start) ? "—" : formatDuration(Math.max(0, now - start))}</span>;
}
