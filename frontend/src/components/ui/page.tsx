/**
 * ASSURIX 4.0 page chrome: a calm eyebrow + large title header over the shared
 * aurora, and clean stat tiles. All layout lives in the `ax-*` classes.
 */
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { RevealTitle } from "./display";

export function PageHeader({
  index,
  title,
  description,
  actions,
  tag,
  lines,
}: {
  index: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  tag?: React.ReactNode;
  lines?: string[];
}) {
  const titleLines = lines ?? [title];
  return (
    <header className="ax-head">
      <div className="ax-head-glow" aria-hidden />
      <div className="ax-head-main">
        <div className="ax-eyebrow">
          <span className="ax-eyebrow-pill">{index}</span>
          {tag}
        </div>
        <RevealTitle lines={titleLines} className="ax-title" />
        {description ? <p className="ax-lede">{description}</p> : null}
      </div>
      {actions ? <div className="ax-head-actions">{actions}</div> : null}
    </header>
  );
}

export function CommandStrip({
  items,
}: {
  items: { label: string; value: React.ReactNode; detail?: string; tone?: "accent" | "critical" | "medium" | "success" | "muted" }[];
}) {
  const toneClass = {
    accent: "text-accent",
    critical: "text-critical",
    medium: "text-medium",
    success: "text-success",
    muted: "text-ink",
  } as const;
  const reduced = useReducedMotion();
  return (
    <div className="ax-stats">
      {items.map((item, i) => (
        <motion.div
          key={item.label}
          initial={reduced ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.55, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="ax-panel ax-stat"
        >
          <p className="ax-stat-label">{item.label}</p>
          <p className={`ax-stat-value ${toneClass[item.tone ?? "muted"]}`}>{item.value}</p>
          {item.detail ? <p className="ax-stat-detail">{item.detail}</p> : null}
        </motion.div>
      ))}
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 px-6 pt-5 text-xs text-ink-muted md:px-8">
      {items.map((item, i) => (
        <span key={item.label + i} className="flex items-center gap-1.5">
          {i > 0 && <ChevronRight size={11} aria-hidden className="opacity-50" />}
          {item.to ? (
            <Link to={item.to} className="transition-colors hover:text-accent">
              {item.label}
            </Link>
          ) : (
            <span className="text-ink">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
