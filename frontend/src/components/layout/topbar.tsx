/**
 * Topbar (4.0): breadcrumb context on the left; project selector, search
 * pill, status cluster, theme, notifications and session menu on the right.
 * Status is always icon + text.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Bell, ChevronRight, CircleCheck, CircleX, LogOut,
  Menu, Moon, Search, Settings2, ShieldCheck, Sun, UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { api, QUERY_KEYS, isDemoMode, isDemoModeLocked, setDemoMode } from "@/services";
import { Select, Switch } from "@/components/ui/form";
import { Popover, Tooltip, Menu as Dropdown, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/overlay";
import { DemoTag, Skeleton } from "@/components/ui/feedback";
import { formatDateTime } from "@/utils/format";
import { Logo, describeRoute } from "./sidebar";
import type { Project } from "@/types";

const PROJECT_KEY = "assurix.project";
const THEME_KEY = "assurix.theme.v2";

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

  // Theme state: ASSURIX 2.0 defaults to the cinematic dark system
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    return (localStorage.getItem(THEME_KEY) as "light" | "dark") || "dark";
  });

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



  const crumb = describeRoute(location.pathname);

  return (
    <header className="ax-top">
      <div className="ax-top-left">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open workspace navigation drawer"
          className="ax-icon-btn ax-only-mobile"
        >
          <Menu size={16} aria-hidden />
        </button>

        <Link to="/app/overview" className="ax-only-mobile">
          <Logo />
        </Link>

        <nav className="ax-crumbs" aria-label="Breadcrumb">
          <span>{crumb.group}</span>
          <ChevronRight size={13} aria-hidden />
          <span className="is-current">{crumb.label}</span>
        </nav>
      </div>

      <div className="ax-top-right">
        {/* Project selector */}
        {projectsQuery.isLoading ? (
          <Skeleton className="ax-hide-xl h-9 w-36 !rounded-full" />
        ) : activeProject ? (
          <div className="ax-hide-xl">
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
        <button type="button" onClick={onOpenPalette} className="ax-search ax-hide-md" aria-label="Search scans and findings">
          <Search size={14} aria-hidden />
          <span>Search scans, findings…</span>
          <kbd className="ax-kbd">Ctrl K</kbd>
        </button>

        {/* Connection status + demo switch */}
        <div className="ax-status ax-hide-xl">
          {demo ? (
            <DemoTag />
          ) : healthQuery.isError ? (
            <Tooltip content="The backend is unreachable. Release status will fail closed.">
              <span className="inline-flex items-center gap-1.5 text-critical">
                <CircleX size={12} aria-hidden /> Backend unreachable
              </span>
            </Tooltip>
          ) : healthQuery.data?.status === "ok" ? (
            <Tooltip content={`Connected to ${healthQuery.data.source}${healthQuery.data.version ? ` · ${healthQuery.data.version}` : ""}${healthQuery.data.aiEnabled ? " · AI enabled" : " · AI off"}`}>
              <span className="inline-flex items-center gap-1.5 text-success">
                <CircleCheck size={12} aria-hidden /> Backend
              </span>
            </Tooltip>
          ) : (
            <Skeleton className="h-4 w-16" />
          )}
          <span className="ax-status-sep" aria-hidden />
          <Tooltip content={demoLocked ? "Demo mode is forced by VITE_DEMO_MODE=1 and cannot be disabled here." : demo ? "Switch to the real backend (reload required)." : "Switch to the synthetic fixture service (reload required)."}>
            <span>
              <Switch checked={demo} onCheckedChange={(v) => setDemoMode(v)} disabled={demoLocked} label={<span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">Demo</span>} />
            </span>
          </Tooltip>
        </div>

        {/* Theme toggle: Light / Dark */}
        <Tooltip content={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}>
          <button type="button" onClick={toggleTheme} aria-label="Toggle visual theme" className="ax-icon-btn">
            {theme === "dark" ? <Sun size={15} className="text-medium" /> : <Moon size={15} className="text-accent" />}
          </button>
        </Tooltip>

        {/* Notifications */}
        <Popover
          trigger={
            <button
              type="button"
              aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
              className="ax-icon-btn"
            >
              <Bell size={15} aria-hidden />
              {unread > 0 && <span className="ax-badge">{unread}</span>}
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

        {/* Active Session & Profile Menu */}
        <Dropdown>
          <MenuTrigger asChild>
            <button type="button" aria-label="User session and role menu" className="ax-icon-btn">
              <UserRound size={15} aria-hidden />
            </button>
          </MenuTrigger>
          <MenuContent width="w-64">
            <div className="px-3 py-2 border-b border-hairline">
              <p className="font-display text-xs font-semibold text-ink">ASSURIX workspace</p>
              <p className="font-mono text-[10px] text-ink-muted">{activeProject?.name ?? "No project selected"}</p>
            </div>
            <MenuLabel>Workspace status</MenuLabel>
            <div className="px-3 py-2 text-xs text-ink-muted">
              <p>Backend: <span className="text-ink">{healthQuery.data?.status ?? "checking"}</span></p>
              <p className="mt-1">AI: <span className="text-ink">{healthQuery.data?.aiAvailable ? "connected" : healthQuery.data?.aiEnabled ? "unverified" : "disabled"}</span></p>
            </div>
            <MenuSeparator />
            <MenuItem onSelect={() => navigate("/app/release-gate")}>
              <ShieldCheck size={13} className="text-ink-muted" aria-hidden />
              <span>View active release gate</span>
            </MenuItem>
            <MenuItem onSelect={() => navigate("/app/settings")}>
              <Settings2 size={13} className="text-ink-muted" aria-hidden />
              <span>Settings & AI status</span>
            </MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={() => navigate("/")}>
              <LogOut size={13} className="text-ink-muted" aria-hidden />
              <span>Exit to marketing site</span>
            </MenuItem>
          </MenuContent>
        </Dropdown>
      </div>
    </header>
  );
}
