/**
 * Topbar (spec item 03): project/release selectors, global search trigger,
 * notification menu, connection status, DEMO MODE indicator + toggle,
 * theme toggle, and active session menu. Status is always icon + text.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Bell, Check, CircleCheck, CircleX, CloudCog, Copy, LogOut,
  Menu, Moon, Search, Settings2, ShieldCheck, Sun, UserRound,
  ChevronDown, FolderKanban, Radar, Plus, ShieldAlert, Globe,
  Braces, Network, GitCompareArrows, FileSearch, FileText
} from "lucide-react";
import { toast } from "sonner";
import { api, QUERY_KEYS, isDemoMode, isDemoModeLocked, setDemoMode } from "@/services";
import { Select, Switch } from "@/components/ui/form";
import { Popover, Tooltip, Menu as Dropdown, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { DemoTag, Skeleton } from "@/components/ui/feedback";
import { formatDateTime } from "@/utils/format";
import { Logo } from "./sidebar";
import { cn } from "@/utils/cn";
import type { Project } from "@/types";

const PROJECT_KEY = "assurix.project";
const THEME_KEY = "assurix.theme";

type SessionRole = "Lead Security Analyst" | "DevSecOps Architect" | "Release Manager";

export function Topbar({
  onOpenPalette,
  onOpenMobileNav,
}: {
  onOpenPalette: () => void;
  onOpenMobileNav: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const demo = isDemoMode();
  const demoLocked = isDemoModeLocked();

  // Theme state: defaults to light per user directive
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    return (localStorage.getItem(THEME_KEY) as "light" | "dark") || "light";
  });

  const [activeRole, setActiveRole] = useState<SessionRole>("Lead Security Analyst");

  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
    } else {
      document.documentElement.classList.add("light");
      document.documentElement.classList.remove("dark");
    }
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    toast.success(`Theme set to ${nextTheme === "light" ? "Light" : "Dark"} mode.`);
  };

  const projectsQuery = useQuery({
    queryKey: QUERY_KEYS.projects,
    queryFn: () => api.listProjects(),
    retry: 0,
  });

  const healthQuery = useQuery({
    queryKey: QUERY_KEYS.health,
    queryFn: () => api.getHealth(),
    refetchInterval: 30_000,
    retry: 0,
  });

  const notificationsQuery = useQuery({
    queryKey: QUERY_KEYS.notifications,
    queryFn: () => api.listNotifications(),
    retry: 0,
  });

  const [projectId, setProjectId] = useState(() => localStorage.getItem(PROJECT_KEY) ?? "");
  const projects = projectsQuery.data?.projects ?? [];
  const activeProject: Project | undefined = projects.find((p) => p.id === projectId) ?? projects[0];

  useEffect(() => {
    if (activeProject && activeProject.id !== projectId) {
      setProjectId(activeProject.id);
      localStorage.setItem(PROJECT_KEY, activeProject.id);
    }
  }, [activeProject, projectId]);

  const [readOverrides, setReadOverrides] = useState<Record<string, boolean>>({});

  const notifications = (notificationsQuery.data ?? []).map((n) => ({
    ...n,
    read: readOverrides[n.id] ?? n.read,
  }));

  const unread = notifications.filter((n) => !n.read).length;

  const handleMarkAllRead = () => {
    const updated: Record<string, boolean> = {};
    notifications.forEach((n) => {
      updated[n.id] = true;
    });
    setReadOverrides(updated);
    toast.success("All notifications marked as read.");
  };

  const handleCopyToken = () => {
    const token = "eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9.assurix.demo.forensic.token." + Date.now();
    navigator.clipboard.writeText(token);
    toast.success("MerchantPay API authorization token copied.");
  };

  const handleSwitchRole = (role: SessionRole) => {
    setActiveRole(role);
    toast.success(`Active persona switched to ${role}.`);
  };

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-hairline/80 bg-sidebar/85 backdrop-blur-xl px-5 transition-colors">
      {/* Left: Menu button + Logo + Horizontal Top Nav */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open workspace navigation drawer"
          className="flex h-9 items-center gap-2 rounded-xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-white/[0.08] backdrop-blur-md px-3 py-1.5 text-xs font-semibold text-ink-muted transition-all shadow-xs hover:bg-white hover:text-ink hover:border-slate-300 active:scale-95"
        >
          <Menu size={16} aria-hidden />
          <span className="hidden sm:inline">Menu</span>
        </button>

        <Link to="/app/overview" className="flex items-center gap-2 pr-2">
          <Logo />
        </Link>

        {/* Top-aligned Nav Bar */}
        <nav className="hidden lg:flex items-center gap-1.5 ml-1" aria-label="Top navigation">
          {/* Direct Link: Overview */}
          <NavLink
            to="/app/overview"
            className={({ isActive }) =>
              cn(
                "relative px-3 py-1.5 rounded-xl text-xs font-medium transition-all",
                isActive
                  ? "bg-blue-50 text-blue-600 dark:bg-accent/15 dark:text-accent font-semibold shadow-2xs border border-blue-200/80 dark:border-accent/30"
                  : "text-ink-muted hover:text-ink hover:bg-slate-100/70 dark:hover:bg-surface-2"
              )
            }
          >
            Overview
          </NavLink>

          {/* Dropdown: Workspace */}
          <Dropdown>
            <MenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium transition-all text-ink-muted hover:text-ink hover:bg-slate-100/70 dark:hover:bg-surface-2",
                  location.pathname.startsWith("/app/projects") || location.pathname.startsWith("/app/scans")
                    ? "bg-blue-50 text-blue-600 dark:bg-accent/15 dark:text-accent font-semibold border border-blue-200/80"
                    : ""
                )}
              >
                <span>Workspace</span>
                <ChevronDown size={12} className="opacity-60" />
              </button>
            </MenuTrigger>
            <MenuContent width="w-52">
              <MenuItem onSelect={() => navigate("/app/projects")}>
                <div className="flex items-center gap-2 text-xs">
                  <FolderKanban size={14} className="text-accent" />
                  <span>Projects & Targets</span>
                </div>
              </MenuItem>
              <MenuItem onSelect={() => navigate("/app/scans")}>
                <div className="flex items-center gap-2 text-xs">
                  <Radar size={14} className="text-accent" />
                  <span>Scan History</span>
                </div>
              </MenuItem>
              <MenuSeparator />
              <MenuItem onSelect={() => navigate("/app/scans/new")}>
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-accent">
                  <Plus size={14} />
                  <span>New Authorised Scan</span>
                </div>
              </MenuItem>
            </MenuContent>
          </Dropdown>

          {/* Dropdown: Security Intelligence */}
          <Dropdown>
            <MenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium transition-all text-ink-muted hover:text-ink hover:bg-slate-100/70 dark:hover:bg-surface-2",
                  location.pathname.startsWith("/app/findings") || location.pathname.startsWith("/app/owasp") || location.pathname.startsWith("/app/inventory")
                    ? "bg-blue-50 text-blue-600 dark:bg-accent/15 dark:text-accent font-semibold border border-blue-200/80"
                    : ""
                )}
              >
                <span>Intelligence</span>
                <ChevronDown size={12} className="opacity-60" />
              </button>
            </MenuTrigger>
            <MenuContent width="w-56">
              <MenuItem onSelect={() => navigate("/app/findings")}>
                <div className="flex items-center gap-2 text-xs">
                  <ShieldAlert size={14} className="text-critical" />
                  <span>Vulnerability Centre</span>
                </div>
              </MenuItem>
              <MenuItem onSelect={() => navigate("/app/owasp/web")}>
                <div className="flex items-center gap-2 text-xs">
                  <Globe size={14} className="text-blue-500" />
                  <span>OWASP Web 2025</span>
                </div>
              </MenuItem>
              <MenuItem onSelect={() => navigate("/app/owasp/api")}>
                <div className="flex items-center gap-2 text-xs">
                  <Braces size={14} className="text-purple-500" />
                  <span>OWASP API 2023</span>
                </div>
              </MenuItem>
              <MenuItem onSelect={() => navigate("/app/inventory")}>
                <div className="flex items-center gap-2 text-xs">
                  <Network size={14} className="text-emerald-500" />
                  <span>API Inventory</span>
                </div>
              </MenuItem>
            </MenuContent>
          </Dropdown>

          {/* Dropdown: Release Assurance */}
          <Dropdown>
            <MenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium transition-all text-ink-muted hover:text-ink hover:bg-slate-100/70 dark:hover:bg-surface-2",
                  location.pathname.startsWith("/app/release-gate") || location.pathname.startsWith("/app/retest") || location.pathname.startsWith("/app/evidence") || location.pathname.startsWith("/app/reports")
                    ? "bg-blue-50 text-blue-600 dark:bg-accent/15 dark:text-accent font-semibold border border-blue-200/80"
                    : ""
                )}
              >
                <span>Release Assurance</span>
                <ChevronDown size={12} className="opacity-60" />
              </button>
            </MenuTrigger>
            <MenuContent width="w-56">
              <MenuItem onSelect={() => navigate("/app/release-gate")}>
                <div className="flex items-center gap-2 text-xs">
                  <ShieldCheck size={14} className="text-success" />
                  <span>Authoritative Gate</span>
                </div>
              </MenuItem>
              <MenuItem onSelect={() => navigate("/app/retest")}>
                <div className="flex items-center gap-2 text-xs">
                  <GitCompareArrows size={14} className="text-blue-500" />
                  <span>Retesting & Comparison</span>
                </div>
              </MenuItem>
              <MenuItem onSelect={() => navigate("/app/evidence")}>
                <div className="flex items-center gap-2 text-xs">
                  <FileSearch size={14} className="text-purple-500" />
                  <span>Evidence Vault</span>
                </div>
              </MenuItem>
              <MenuItem onSelect={() => navigate("/app/reports")}>
                <div className="flex items-center gap-2 text-xs">
                  <FileText size={14} className="text-amber-500" />
                  <span>VAPT Report Centre</span>
                </div>
              </MenuItem>
            </MenuContent>
          </Dropdown>
        </nav>
      </div>

      {/* Right side controls */}
      <div className="flex items-center gap-2">
        {/* Project selector */}
        {projectsQuery.isLoading ? (
          <Skeleton className="h-9 w-36" />
        ) : activeProject ? (
          <div className="hidden xl:flex items-center gap-2">
            <Select
              ariaLabel="Project"
              value={activeProject?.id ?? null}
              onValueChange={(v) => {
                setProjectId(v);
                localStorage.setItem(PROJECT_KEY, v);
              }}
              options={projects.map((p) => ({ value: p.id, label: p.name, hint: `${p.environment ?? "sandbox"}` }))}
              className="w-44"
            />
          </div>
        ) : null}

        {/* Global search / command palette */}
        <Button
          variant="secondary"
          size="sm"
          onClick={onOpenPalette}
          className="min-w-40 justify-start text-ink-muted shadow-xs hover:text-ink hidden sm:inline-flex"
        >
          <Search size={13} aria-hidden />
          <span className="flex-1 text-left truncate">Search scans, findings…</span>
          <kbd className="rounded-md border border-hairline bg-surface-1 px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">Ctrl K</kbd>
        </Button>

        {/* Theme toggle: Light / Dark */}
        <Tooltip content={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle visual theme"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-white/[0.08] backdrop-blur-md text-ink-muted transition-all shadow-[0_2px_8px_rgba(0,0,0,0.04),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] hover:bg-white hover:border-slate-300 dark:hover:bg-white/[0.14] hover:text-ink active:scale-95"
          >
            {theme === "dark" ? <Sun size={15} className="text-medium" /> : <Moon size={15} className="text-accent" />}
          </button>
        </Tooltip>

        {/* Notifications */}
        <Popover
          trigger={
            <button
              type="button"
              aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-white/[0.08] backdrop-blur-md text-ink-muted transition-all shadow-[0_2px_8px_rgba(0,0,0,0.04),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] hover:bg-white hover:border-slate-300 dark:hover:bg-white/[0.14] hover:text-ink active:scale-95"
            >
              <Bell size={15} aria-hidden />
              {unread > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-critical px-1 font-mono text-[9px] font-bold text-white shadow-sm">
                  {unread}
                </span>
              )}
            </button>
          }
        >
          <div className="p-1 w-80">
            <div className="flex items-center justify-between border-b border-hairline px-3 py-2">
              <span className="font-mono text-xs font-semibold text-ink">Notifications</span>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="font-mono text-[11px] text-accent hover:underline"
                >
                  Mark all read
                </button>
              )}
            </div>
            {notificationsQuery.isLoading ? (
              <div className="flex flex-col gap-2 p-3">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-56" />
              </div>
            ) : notificationsQuery.isError ? (
              <div className="p-3 text-2xs text-ink-muted">Notifications require a confirmed backend route — planned.</div>
            ) : notifications.length === 0 ? (
              <div className="p-4 text-center font-mono text-2xs text-ink-muted">No unread notifications</div>
            ) : (
              notifications.slice(0, 6).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setReadOverrides((prev) => ({ ...prev, [n.id]: true }));
                    if (n.link) navigate(n.link);
                  }}
                  className="flex w-full flex-col items-start gap-1 rounded-[3px] px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
                >
                  <span className="flex w-full items-center gap-2">
                    <span className={n.read ? "h-1.5 w-1.5 rounded-full bg-ink-muted/30" : "h-1.5 w-1.5 rounded-full bg-accent"} aria-hidden />
                    <span className="flex-1 text-xs font-medium text-ink">{n.title}</span>
                    <span className="font-mono text-[10px] text-ink-muted tnum">{formatDateTime(n.createdAt)}</span>
                  </span>
                  <span className="pl-3.5 text-2xs leading-relaxed text-ink-muted">{n.detail}</span>
                </button>
              ))
            )}
          </div>
        </Popover>

        {/* Connection status */}
        {demo ? (
          <DemoTag />
        ) : healthQuery.isError ? (
          <Tooltip content="The backend is unreachable. Release status will fail closed.">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-critical">
              <CircleX size={12} aria-hidden /> Backend unreachable
            </span>
          </Tooltip>
        ) : healthQuery.data?.status === "ok" ? (
          <Tooltip content={`Connected to ${healthQuery.data.source}${healthQuery.data.version ? ` · ${healthQuery.data.version}` : ""}${healthQuery.data.aiEnabled ? " · AI enabled" : " · AI off"}`}>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-success">
              <CircleCheck size={12} aria-hidden /> Backend
            </span>
          </Tooltip>
        ) : (
          <Skeleton className="h-5 w-20" />
        )}

        {/* Demo mode toggle */}
        <Tooltip content={demoLocked ? "Demo mode is forced by VITE_DEMO_MODE=1 and cannot be disabled here." : demo ? "Switch to the real backend (reload required)." : "Switch to the synthetic fixture service (reload required)."}>
          <span className="hidden xl:block">
            <Switch checked={demo} onCheckedChange={(v) => setDemoMode(v)} disabled={demoLocked} label={<span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">Demo</span>} />
          </span>
        </Tooltip>

        {/* Active Session & Profile Menu */}
        <Dropdown>
          <MenuTrigger asChild>
            <button
              type="button"
              aria-label="User session and role menu"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-white/[0.08] backdrop-blur-md text-ink-muted transition-all shadow-[0_2px_8px_rgba(0,0,0,0.04),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] hover:text-ink hover:border-slate-300 dark:hover:border-white/25 active:scale-95"
            >
              <UserRound size={15} aria-hidden />
            </button>
          </MenuTrigger>
          <MenuContent width="w-64">
            <div className="px-3 py-2 border-b border-hairline">
              <p className="font-display text-xs font-semibold text-ink">MerchantPay SecOps</p>
              <p className="font-mono text-[10px] text-ink-muted">secops-auditor@merchantpay.io</p>
            </div>

            <MenuLabel>Active Persona</MenuLabel>
            <MenuItem onSelect={() => handleSwitchRole("Lead Security Analyst")}>
              <div className="flex w-full items-center justify-between text-xs">
                <span>Lead Security Analyst</span>
                {activeRole === "Lead Security Analyst" && <Check size={13} className="text-accent" />}
              </div>
            </MenuItem>
            <MenuItem onSelect={() => handleSwitchRole("DevSecOps Architect")}>
              <div className="flex w-full items-center justify-between text-xs">
                <span>DevSecOps Architect</span>
                {activeRole === "DevSecOps Architect" && <Check size={13} className="text-accent" />}
              </div>
            </MenuItem>
            <MenuItem onSelect={() => handleSwitchRole("Release Manager")}>
              <div className="flex w-full items-center justify-between text-xs">
                <span>Release Manager</span>
                {activeRole === "Release Manager" && <Check size={13} className="text-accent" />}
              </div>
            </MenuItem>

            <MenuSeparator />

            <MenuItem onSelect={handleCopyToken}>
              <Copy size={13} className="text-ink-muted" aria-hidden />
              <span>Copy API token</span>
            </MenuItem>
            <MenuItem onSelect={() => navigate("/app/release-gate")}>
              <ShieldCheck size={13} className="text-ink-muted" aria-hidden />
              <span>View active release gate</span>
            </MenuItem>
            <MenuItem onSelect={() => navigate("/app/settings")}>
              <Settings2 size={13} className="text-ink-muted" aria-hidden />
              <span>Settings & shortcuts</span>
            </MenuItem>

            <MenuSeparator />

            <MenuItem onSelect={() => toast.info("Active session reset. Operating under local authorization policy.")}>
              <LogOut size={13} className="text-critical" aria-hidden />
              <span className="text-critical">Reset session state</span>
            </MenuItem>
          </MenuContent>
        </Dropdown>
      </div>
    </header>
  );
}
