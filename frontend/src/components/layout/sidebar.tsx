/**
 * Application sidebar (spec item 03): collapsible grouped navigation with a
 * shared-layout cyan pill for the active route. Planned P1/P2 items render
 * disabled with an explanatory tooltip (never dead links).
 */
import { NavLink } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  LayoutDashboard, FolderKanban, Radar, ShieldAlert, Globe, Braces, Network,
  ShieldCheck, GitCompareArrows, FileSearch, FileText, Plus,
  KanbanSquare, ScrollText, IdCard, History, Waypoints, Plug, ListChecks,
  Settings2, PanelLeftClose, PanelLeftOpen, type LucideIcon,
} from "lucide-react";
import { cn } from "@/utils/cn";
import { spring } from "@/utils/motion";
import { Tooltip } from "@/components/ui/overlay";
import { isDemoMode } from "@/services/demo-mode";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  planned?: boolean;
  plannedNote?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const GROUPS: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { to: "/app/overview", label: "Overview", icon: LayoutDashboard },
      { to: "/app/projects", label: "Projects & targets", icon: FolderKanban },
      { to: "/app/scans", label: "Scan history", icon: Radar },
      { to: "/app/scans/new", label: "New scan", icon: Plus },
    ],
  },
  {
    label: "Security intelligence",
    items: [
      { to: "/app/findings", label: "Vulnerability centre", icon: ShieldAlert },
      { to: "/app/owasp/web", label: "OWASP Web 2025", icon: Globe },
      { to: "/app/owasp/api", label: "OWASP API 2023", icon: Braces },
      { to: "/app/inventory", label: "API inventory", icon: Network },
    ],
  },
  {
    label: "Release assurance",
    items: [
      { to: "/app/release-gate", label: "Release gate", icon: ShieldCheck },
      { to: "/app/retest", label: "Retesting & comparison", icon: GitCompareArrows },
      { to: "/app/evidence", label: "Evidence vault", icon: FileSearch },
      { to: "/app/reports", label: "VAPT report centre", icon: FileText },
    ],
  },
  {
    label: "Planned",
    items: [
      { to: "/app/remediation", label: "Remediation workspace", icon: KanbanSquare, planned: true, plannedNote: "P1 — remediation Kanban moves to Verified only after a backend-confirmed retest." },
      { to: "/app/policy", label: "Security policy", icon: ScrollText, planned: true, plannedNote: "P1 — policy editing with backend validation and audit." },
      { to: "/app/passport", label: "Release passport", icon: IdCard, planned: true, plannedNote: "P1 — backend-issued evidence manifest fingerprint." },
      { to: "/app/releases", label: "Release history", icon: History, planned: true, plannedNote: "P1 — chronological releases with approval scope." },
      { to: "/app/risk-map", label: "Risk map", icon: Waypoints, planned: true, plannedNote: "P2 — React Flow component graph derived from the inventory." },
      { to: "/app/integrations", label: "Integrations", icon: Plug, planned: true, plannedNote: "P2 — ZAP, Bandit, pip-audit, CI status." },
      { to: "/app/audit", label: "Audit logs & team", icon: ListChecks, planned: true, plannedNote: "P2 — backend-enforced permissions; UI hiding is not access control." },
      { to: "/app/settings", label: "Settings", icon: Settings2, planned: true, plannedNote: "P2 — profile, preferences, docs and shortcuts." },
    ],
  },
];

export const SIDEBAR_STORAGE_KEY = "assurix.sidebar-collapsed";

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden>
        <path d="M16 5l9 4v7c0 5.2-3.6 9.4-9 11-5.4-1.6-9-5.8-9-11V9l9-4z" fill="none" stroke="#22D3EE" strokeWidth="2" />
        <path d="M11.5 16.5l3 3 6-6.5" fill="none" stroke="#F1F5F9" strokeWidth="2" strokeLinecap="square" />
      </svg>
      {!collapsed && (
        <span className="font-display text-sm font-bold tracking-[0.08em] text-ink">
          ASSURIX
        </span>
      )}
    </span>
  );
}

export function SidebarContent({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const reduced = useReducedMotion();
  const demo = isDemoMode();

  return (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-13 items-center hairline-b px-4", collapsed ? "justify-center" : "justify-between")}>
        {collapsed ? <Logo collapsed /> : <Logo />}
      </div>

      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-2 py-3">
        {GROUPS.map((group) => (
          <div key={group.label} className="mb-4">
            {!collapsed && <div className="px-3 pb-1.5 micro-label">{group.label}</div>}
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const link = (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      cn(
                        "group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs outline-none transition-colors",
                        collapsed && "justify-center px-0",
                        isActive
                          ? "text-blue-600 dark:text-accent font-semibold"
                          : "text-ink-muted hover:bg-black/[0.03] dark:hover:bg-surface-2 hover:text-ink",
                        "focus-visible:bg-surface-2",
                      )
                    }
                    onClick={onNavigate}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="nav-active-pill"
                            transition={reduced ? { duration: 0.12 } : spring.snappy}
                            className="absolute inset-0 rounded-xl border border-blue-500/20 dark:border-accent/25 bg-blue-50 dark:bg-accent/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]"
                          />
                        )}
                        <Icon size={15} className={cn("relative z-10 shrink-0", isActive ? "text-blue-600 dark:text-accent" : "text-ink-muted group-hover:text-ink")} aria-hidden />
                        {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
                        {!collapsed && item.planned && <span className="relative z-10 ml-auto font-mono text-[9px] uppercase tracking-[0.1em] text-ink-muted/70 bg-surface-2 px-1.5 py-0.5 rounded-md border border-hairline">Planned</span>}
                      </>
                    )}
                  </NavLink>
                );
                return (
                  <li key={item.to}>
                    {item.planned ? (
                      <Tooltip content={item.plannedNote ?? "Planned"} side="right">
                        {link}
                      </Tooltip>
                    ) : (
                      link
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={cn("hairline-t px-4 py-3", collapsed && "px-2")}>
        {demo && !collapsed && (
          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-accent">Demo mode active</p>
        )}
        <p className={cn("font-mono text-[10px] text-ink-muted/70", collapsed && "text-center")}>
          {collapsed ? "v0.1" : "assurix-web v0.1.0 · Synapse 2.0"}
        </p>
      </div>
    </div>
  );
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 56 : 236 }}
      transition={spring.panel}
      style={{ willChange: "width" }}
      className="relative z-20 hidden shrink-0 border-r border-hairline/80 bg-sidebar/85 backdrop-blur-xl lg:block"
    >
      <SidebarContent collapsed={collapsed} />
      <button
        type="button"
        onClick={onToggle}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="absolute -right-3 top-16 z-30 flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-surface-2 text-ink-muted transition-colors hover:text-accent"
      >
        {collapsed ? <PanelLeftOpen size={12} aria-hidden /> : <PanelLeftClose size={12} aria-hidden />}
      </button>
    </motion.aside>
  );
}
