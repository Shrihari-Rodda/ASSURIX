/**
 * Application sidebar (4.0 "Aurora Clean"): a floating glass rail with a
 * single primary action, four calm navigation groups, and a workspace
 * status card. Only working product sections are listed.
 */
import { Link, NavLink } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  LayoutDashboard, FolderKanban, Radar, ShieldAlert, Globe, Braces, Network,
  ShieldCheck, GitCompareArrows, FileSearch, FileText, Plus, Waypoints,
  Settings2, PanelLeftClose, PanelLeftOpen, type LucideIcon,
} from "lucide-react";
import { cn } from "@/utils/cn";
import { spring } from "@/utils/motion";
import { isDemoMode } from "@/services/demo-mode";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const GROUPS: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { to: "/app/overview", label: "Dashboard", icon: LayoutDashboard },
      { to: "/app/projects", label: "Projects", icon: FolderKanban },
      { to: "/app/inventory", label: "API inventory", icon: Network },
    ],
  },
  {
    label: "Assess",
    items: [
      { to: "/app/scans", label: "Scan history", icon: Radar },
      { to: "/app/findings", label: "Findings", icon: ShieldAlert },
      { to: "/app/evidence", label: "Evidence vault", icon: FileSearch },
      { to: "/app/attack-paths", label: "Attack paths", icon: Waypoints },
    ],
  },
  {
    label: "Standards",
    items: [
      { to: "/app/owasp/web", label: "OWASP Web 2025", icon: Globe },
      { to: "/app/owasp/api", label: "OWASP API 2023", icon: Braces },
    ],
  },
  {
    label: "Release",
    items: [
      { to: "/app/release-gate", label: "Release gate", icon: ShieldCheck },
      { to: "/app/retest", label: "Retesting", icon: GitCompareArrows },
      { to: "/app/reports", label: "Reports", icon: FileText },
    ],
  },
];

const SETTINGS_ITEM: NavItem = { to: "/app/settings", label: "Settings", icon: Settings2 };
const NEW_SCAN_ITEM: NavItem = { to: "/app/scans/new", label: "New scan", icon: Plus };

export const SIDEBAR_STORAGE_KEY = "assurix.sidebar-collapsed";

/** Resolve a pathname to its navigation group + page label (for the topbar crumbs). */
export function describeRoute(pathname: string): { group: string; label: string } {
  if (pathname.startsWith(NEW_SCAN_ITEM.to)) return { group: "Assess", label: "New scan" };
  if (pathname.startsWith(SETTINGS_ITEM.to)) return { group: "Workspace", label: "Settings" };
  let best: { group: string; label: string; len: number } | null = null;
  for (const group of GROUPS) {
    for (const item of group.items) {
      if ((pathname === item.to || pathname.startsWith(`${item.to}/`)) && (!best || item.to.length > best.len)) {
        best = { group: group.label, label: item.label, len: item.to.length };
      }
    }
  }
  if (best) return { group: best.group, label: best.label };
  return { group: "Workspace", label: "Dashboard" };
}

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return (
    <span className="ax-logo group flex items-center gap-2.5">
      <span className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[#31cdcf]/40 bg-[#31cdcf]/10 text-[#31cdcf] shadow-[0_0_15px_rgba(49,205,207,0.25)] transition-all group-hover:scale-105">
        <ShieldCheck size={18} aria-hidden />
        <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#31cdcf] opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-[#31cdcf]" />
        </span>
      </span>
      {!collapsed && (
        <span className="flex flex-col">
          <span className="ax-logo-word tracking-[0.16em]">ASSURIX</span>
          <span className="font-mono text-[8px] uppercase tracking-wider text-[#31cdcf] -mt-0.5">Hyperautomation</span>
        </span>
      )}
    </span>
  );
}

function NavItemLink({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate?: () => void }) {
  const reduced = useReducedMotion();
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      title={collapsed ? item.label : undefined}
      onClick={onNavigate}
      className={({ isActive }) => cn("ax-nav-link outline-none", collapsed && "is-collapsed", isActive && "is-active")}
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="nav-active-pill"
              transition={reduced ? { duration: 0.12 } : spring.snappy}
              className="ax-nav-active"
            />
          )}
          <Icon size={16} aria-hidden />
          {!collapsed && <span className="ax-nav-text">{item.label}</span>}
        </>
      )}
    </NavLink>
  );
}

export function SidebarContent({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const demo = isDemoMode();

  return (
    <div className="ax-side-inner">
      <div className={cn("ax-brand", collapsed && "is-collapsed")}>
        <Link to="/app/overview" onClick={onNavigate} aria-label="ASSURIX dashboard" className="outline-none">
          <Logo collapsed={collapsed} />
        </Link>
      </div>

      <div className="ax-side-cta">
        <Link
          to={NEW_SCAN_ITEM.to}
          onClick={onNavigate}
          aria-label="New scan"
          title={collapsed ? "New scan" : undefined}
          className={cn("ax-cta btn-glow", collapsed && "is-icon")}
        >
          <Plus size={16} aria-hidden />
          {!collapsed && <span>New scan</span>}
        </Link>
      </div>

      <nav aria-label="Primary" className="ax-nav-scroll">
        {GROUPS.map((group) => (
          <div key={group.label} className="ax-nav-group">
            {collapsed ? <span className="ax-nav-sep" aria-hidden /> : <p className="ax-nav-label">{group.label}</p>}
            <ul>
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavItemLink item={item} collapsed={collapsed} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="ax-side-foot">
        <NavItemLink item={SETTINGS_ITEM} collapsed={collapsed} onNavigate={onNavigate} />
        {!collapsed && (
          <div className="ax-envcard">
            <span className={cn("ax-dot", demo && "is-demo")} aria-hidden />
            <div>
              <p className="ax-envcard-title">{demo ? "Demo workspace" : "Live workspace"}</p>
              <p className="ax-envcard-sub">Evidence-led release assurance</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 72 : 256 }}
      transition={spring.panel}
      style={{ willChange: "width" }}
      className="ax-side"
    >
      <SidebarContent collapsed={collapsed} />
      <button
        type="button"
        onClick={onToggle}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="ax-edge-toggle"
      >
        {collapsed ? <PanelLeftOpen size={12} aria-hidden /> : <PanelLeftClose size={12} aria-hidden />}
      </button>
    </motion.aside>
  );
}
