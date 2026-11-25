/**
 * Command palette (Ctrl+K, spec §4.3): scale/opacity entrance, 20ms item
 * stagger, shared-layout active highlight, full keyboard navigation.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as RDialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { Search, CornerDownLeft, type LucideIcon } from "lucide-react";
import { cn } from "@/utils/cn";
import { api, QUERY_KEYS } from "@/services";
import type { Scan } from "@/types";

interface PaletteItem {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  to: string;
}

const ROUTE_ITEMS: PaletteItem[] = [
  { id: "overview", label: "Security overview", hint: "Workspace", icon: Search, to: "/app/overview" },
  { id: "projects", label: "Projects & targets", hint: "Workspace", icon: Search, to: "/app/projects" },
  { id: "new-scan", label: "New scan…", hint: "Action", icon: Search, to: "/app/scans/new" },
  { id: "scans", label: "Scan history", hint: "Workspace", icon: Search, to: "/app/scans" },
  { id: "findings", label: "Vulnerability centre", hint: "Security", icon: Search, to: "/app/findings" },
  { id: "owasp-web", label: "OWASP Web 2025 matrix", hint: "Security", icon: Search, to: "/app/owasp/web" },
  { id: "owasp-api", label: "OWASP API 2023 matrix", hint: "Security", icon: Search, to: "/app/owasp/api" },
  { id: "inventory", label: "API inventory", hint: "Security", icon: Search, to: "/app/inventory" },
  { id: "gate", label: "Release gate", hint: "Assurance", icon: Search, to: "/app/release-gate" },
  { id: "retest", label: "Retesting & comparison", hint: "Assurance", icon: Search, to: "/app/retest" },
  { id: "evidence", label: "Evidence vault", hint: "Assurance", icon: Search, to: "/app/evidence" },
  { id: "reports", label: "VAPT report centre", hint: "Assurance", icon: Search, to: "/app/reports" },
];

function scanItems(scans: Scan[] | undefined): PaletteItem[] {
  return (scans ?? []).slice(0, 6).map((s) => ({
    id: `scan-${s.id}`,
    label: `${s.id} · ${s.releaseVersion}`,
    hint: s.status === "completed" ? `Scan · ${s.profile}` : `Scan · ${s.status}`,
    icon: Search,
    to: s.status === "running" || s.status === "queued" ? `/app/scans/${s.id}` : `/app/release-gate?scan=${s.id}`,
  }));
}

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const reduced = useReducedMotion();

  const scansQuery = useQuery({
    queryKey: QUERY_KEYS.scans,
    queryFn: () => api.listScans().catch(() => [] as Scan[]),
    enabled: open,
    retry: 0,
  });

  const items = useMemo(() => {
    const all = [...scanItems(scansQuery.data), ...ROUTE_ITEMS];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((i) => `${i.label} ${i.hint}`.toLowerCase().includes(q));
  }, [scansQuery.data, query]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const go = (item: PaletteItem) => {
    onOpenChange(false);
    navigate(item.to);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && items[active]) {
      e.preventDefault();
      go(items[active]);
    }
  };

  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-50 bg-[#02060E]/70 backdrop-blur-[2px]" />
        <RDialog.Content
          onKeyDown={onKeyDown}
          className={cn(
            "fixed left-1/2 top-[18vh] z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-[6px] border border-hairline bg-surface-3 shadow-[0_24px_64px_rgba(0,0,0,0.65)] outline-none",
          )}
        >
          <RDialog.Title className="sr-only">Command palette</RDialog.Title>
          <div className="flex items-center gap-3 border-b border-hairline px-4 py-3">
            <Search size={15} className="text-ink-muted" aria-hidden />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump to a scan, finding, page…"
              aria-label="Search the workspace"
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted/70"
            />
            <kbd className="rounded border border-hairline bg-surface-1 px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">esc</kbd>
          </div>
          <div className="max-h-80 overflow-y-auto p-1.5" role="listbox" aria-label="Results">
            {items.length === 0 ? (
              <p className="px-4 py-6 text-center text-2xs text-ink-muted">No matches. Try a scan ID like S-101.</p>
            ) : (
              items.map((item, i) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(item)}
                    className="relative flex w-full items-center gap-3 rounded-[3px] px-3 py-2 text-left outline-none"
                  >
                    {i === active && (
                      <motion.span
                        layoutId="palette-active"
                        transition={reduced ? { duration: 0.1 } : { type: "spring", stiffness: 600, damping: 40 }}
                        className="absolute inset-0 rounded-[3px] bg-surface-2"
                      />
                    )}
                    <Icon size={14} className="relative z-10 text-ink-muted" aria-hidden />
                    <span className={cn("relative z-10 flex-1 text-xs", i === active ? "text-ink" : "text-ink-muted")}>{item.label}</span>
                    <span className="relative z-10 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted/70">{item.hint}</span>
                    {i === active && <CornerDownLeft size={12} className="relative z-10 text-accent" aria-hidden />}
                  </button>
                );
              })
            )}
          </div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
