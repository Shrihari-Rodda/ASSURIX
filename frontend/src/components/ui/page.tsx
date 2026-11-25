/**
 * Page chrome: breadcrumb-derived header with kinetic title reveal,
 * editorial index marker, and right-side actions.
 */
import { Link } from "react-router-dom";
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
    <div className="hairline-b relative">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 px-8 pb-6 pt-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <span className="font-mono text-2xs text-ink-muted tnum">{index}</span>
            {tag}
          </div>
          <RevealTitle lines={titleLines} className="mt-2 text-2xl sm:text-3xl" />
          {description ? <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 px-8 pt-4 text-2xs text-ink-muted">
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
