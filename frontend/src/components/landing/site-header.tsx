/**
 * Torq.io-style Floating Navbar with Light & Dark Theme Toggle.
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { ArrowRight, Menu, Moon, ShieldCheck, Sun, X } from "lucide-react";

type Item = { label: string; hint?: string; to?: string; href?: string };
type Column = { title: string; items: Item[] };
interface Group {
  id: string;
  label: string;
  lead: { title: string; text: string; to?: string; href?: string };
  columns: Column[];
}

const GROUPS: Group[] = [
  {
    id: "platform",
    label: "Platform",
    lead: {
      title: "ASSURIX Release Assurance",
      text: "Assess, prove, retest, and decide in one connected security workflow.",
      href: "#workflow-tabs",
    },
    columns: [
      {
        title: "Capabilities",
        items: [
          { label: "Assessment engine", hint: "Bounded, non-destructive checks", href: "#workflow-tabs" },
          { label: "Evidence vault", hint: "Masked proof behind every finding", to: "/app/evidence" },
          { label: "Attack paths", hint: "How weaknesses combine", to: "/app/attack-paths" },
          { label: "Release gate", hint: "Deterministic GO / NO-GO", to: "/app/release-gate" },
        ],
      },
      {
        title: "Workspace",
        items: [
          { label: "Dashboard", to: "/app/overview" },
          { label: "API inventory", to: "/app/inventory" },
          { label: "Retesting", to: "/app/retest" },
          { label: "Reports", to: "/app/reports" },
        ],
      },
    ],
  },
  {
    id: "solutions",
    label: "Solutions",
    lead: {
      title: "Built for the release moment",
      text: "When a build is about to ship, ASSURIX answers one question: is it safe?",
      href: "#release",
    },
    columns: [
      {
        title: "By Team",
        items: [
          { label: "Application security", hint: "Findings with proof", to: "/app/findings" },
          { label: "Platform & DevOps", hint: "A gate your pipeline can trust", to: "/app/release-gate" },
          { label: "Audit & compliance", hint: "Reproducible reports", to: "/app/reports" },
        ],
      },
      {
        title: "By Standard",
        items: [
          { label: "OWASP Web 2025", to: "/app/owasp/web" },
          { label: "OWASP API 2023", to: "/app/owasp/api" },
        ],
      },
    ],
  },
];

function NavTarget({
  item,
  onNavigate,
  className,
  children,
}: {
  item: { to?: string; href?: string };
  onNavigate: () => void;
  className: string;
  children: React.ReactNode;
}) {
  if (item.to) {
    return (
      <Link to={item.to} onClick={onNavigate} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={item.href ?? "#"} onClick={onNavigate} className={className}>
      {children}
    </a>
  );
}

export function SiteHeader({
  theme = "dark",
  onToggleTheme,
}: {
  theme?: "light" | "dark";
  onToggleTheme?: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const [solid, setSolid] = useState(false);
  const wrap = useRef<HTMLElement>(null);
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", (y) => setSolid(y > 20));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(null);
        setMobile(false);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, []);

  const close = () => {
    setOpen(null);
    setMobile(false);
  };
  const active = GROUPS.find((g) => g.id === open);

  return (
    <header ref={wrap} onMouseLeave={() => setOpen(null)} className="fixed inset-x-0 top-0 z-50 px-4 pt-3.5 sm:px-6 lg:px-10">
      <div
        className={`mx-auto flex h-16 w-full max-w-[1360px] items-center justify-between rounded-xl border px-5 transition-all duration-300 ${
          solid || open
            ? "border-black/10 bg-white/90 shadow-[0_16px_40px_rgba(15,23,42,0.1)] backdrop-blur-xl dark:border-white/15 dark:bg-black/90 dark:shadow-[0_20px_50px_rgba(0,0,0,0.85)]"
            : "border-black/10 bg-white/75 backdrop-blur-md dark:border-white/10 dark:bg-black/65"
        }`}
      >
        {/* Left: Compact wordmark + nav */}
        <div className="flex items-center gap-8">
          <Link to="/" onClick={close} className="flex items-center gap-2 text-[#0f172a] dark:text-white">
            <ShieldCheck size={20} className="text-[#0284c7] dark:text-[#31cdcf]" />
            <span className="font-display text-lg font-bold tracking-[0.06em]">assurix</span>
            <span className="font-mono text-sm font-bold text-[#0f172a]/50 dark:text-white/70">=</span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
            {GROUPS.map((g) => {
              const isOpen = open === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onMouseEnter={() => setOpen(g.id)}
                  onClick={() => setOpen(isOpen ? null : g.id)}
                  aria-expanded={isOpen}
                  className={`rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                    isOpen
                      ? "bg-black/[0.06] text-[#0f172a] dark:bg-white/10 dark:text-white"
                      : "text-[#0f172a]/70 hover:text-[#0f172a] dark:text-white/75 dark:hover:text-white"
                  }`}
                >
                  {g.label}
                </button>
              );
            })}
            <a href="#promises" className="rounded-lg px-3.5 py-1.5 text-[13px] font-medium text-[#0f172a]/70 transition-colors hover:text-[#0f172a] dark:text-white/75 dark:hover:text-white">
              Capabilities
            </a>
            <a href="#attack-paths" className="rounded-lg px-3.5 py-1.5 text-[13px] font-medium text-[#0f172a]/70 transition-colors hover:text-[#0f172a] dark:text-white/75 dark:hover:text-white">
              Attack Paths
            </a>
            <a href="#proof" className="rounded-lg px-3.5 py-1.5 text-[13px] font-medium text-[#0f172a]/70 transition-colors hover:text-[#0f172a] dark:text-white/75 dark:hover:text-white">
              Evidence
            </a>
            <a href="#trust-model" className="rounded-lg px-3.5 py-1.5 text-[13px] font-medium text-[#0f172a]/70 transition-colors hover:text-[#0f172a] dark:text-white/75 dark:hover:text-white">
              Architecture
            </a>
          </nav>
        </div>

        {/* Right: Theme Toggle + New Scan + Solid CTA */}
        <div className="hidden items-center gap-4 md:flex">
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-black/10 bg-black/[0.03] text-[#0f172a]/75 transition-colors hover:bg-black/[0.08] hover:text-[#0f172a] dark:border-white/15 dark:bg-white/[0.05] dark:text-white/80 dark:hover:bg-white/10 dark:hover:text-white"
            >
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          )}
          <Link to="/app/scans/new" className="text-[13px] font-medium text-[#0f172a]/75 transition-colors hover:text-[#0f172a] dark:text-white/80 dark:hover:text-white">
            New Scan
          </Link>
          <Link
            to="/app/overview"
            className="rounded-full bg-[#0f172a] px-5 py-2 text-[13px] font-semibold text-white transition-all hover:bg-[#1e293b] dark:bg-white dark:text-black dark:hover:bg-white/90 dark:hover:shadow-[0_0_24px_rgba(255,255,255,0.35)]"
          >
            Launch Console
          </Link>
        </div>

        {/* Mobile Actions */}
        <div className="flex items-center gap-2 lg:hidden">
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 text-[#0f172a]/80 dark:border-white/10 dark:text-white/80"
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobile((m) => !m)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 text-[#0f172a]/80 hover:bg-black/5 dark:border-white/10 dark:text-white/80 dark:hover:bg-white/10"
            aria-label={mobile ? "Close menu" : "Open menu"}
          >
            {mobile ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {/* Desktop Dropdown */}
      <AnimatePresence>
        {active && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.18 }}
            className="mx-auto mt-2 hidden max-w-[1360px] rounded-xl border border-black/10 bg-white/95 p-8 shadow-[0_24px_64px_rgba(15,23,42,0.12)] backdrop-blur-2xl dark:border-white/10 dark:bg-black/95 dark:shadow-[0_24px_64px_rgba(0,0,0,0.9)] lg:block"
          >
            <div className="grid grid-cols-12 gap-8">
              <div className="col-span-4 rounded-xl border border-black/[0.08] bg-black/[0.02] p-6 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <h3 className="font-display text-xl font-bold text-[#0f172a] dark:text-white">{active.lead.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#64748b] dark:text-white/60">{active.lead.text}</p>
                <NavTarget
                  item={active.lead}
                  onNavigate={close}
                  className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284c7] hover:text-[#0f172a] dark:text-[#31cdcf] dark:hover:text-white"
                >
                  <span>Explore</span>
                  <ArrowRight size={13} />
                </NavTarget>
              </div>
              <div className="col-span-8 grid grid-cols-2 gap-8">
                {active.columns.map((col) => (
                  <div key={col.title}>
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-white/40">{col.title}</p>
                    <ul className="mt-3 space-y-2">
                      {col.items.map((item) => (
                        <li key={item.label}>
                          <NavTarget item={item} onNavigate={close} className="group block rounded-lg p-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.04]">
                            <span className="text-sm font-medium text-[#0f172a] group-hover:text-[#0284c7] dark:text-white dark:group-hover:text-[#31cdcf]">{item.label}</span>
                            {item.hint && <p className="text-xs text-[#64748b] dark:text-white/45">{item.hint}</p>}
                          </NavTarget>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobile && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mx-auto mt-2 max-w-[1360px] overflow-hidden rounded-xl border border-black/10 bg-white/95 p-6 backdrop-blur-2xl dark:border-white/10 dark:bg-black/95 lg:hidden"
          >
            <div className="space-y-5">
              {GROUPS.map((g) => (
                <div key={g.id}>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#0284c7] dark:text-[#31cdcf]">{g.label}</p>
                  <div className="mt-2 grid gap-1.5">
                    {g.columns.flatMap((c) => c.items).map((it) => (
                      <NavTarget key={it.label} item={it} onNavigate={close} className="block py-1 text-sm text-[#0f172a]/80 hover:text-[#0f172a] dark:text-white/80 dark:hover:text-white">
                        {it.label}
                      </NavTarget>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex flex-col gap-2.5 border-t border-black/10 pt-4 dark:border-white/10">
                <Link to="/app/overview" onClick={close} className="rounded-full bg-[#0f172a] py-2.5 text-center text-sm font-semibold text-white dark:bg-white dark:text-black">
                  Launch Console
                </Link>
                <Link to="/app/scans/new" onClick={close} className="rounded-full border border-black/20 py-2.5 text-center text-sm font-medium text-[#0f172a] dark:border-white/20 dark:text-white">
                  New Scan
                </Link>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
