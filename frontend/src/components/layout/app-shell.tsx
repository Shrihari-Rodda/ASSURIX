/**
 * ASSURIX 4.0 workspace shell: floating glass sidebar, inset content window,
 * slim topbar, scroll progress, Ctrl+K palette, mobile drawer, page transitions.
 */
import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion, useScroll } from "framer-motion";
import * as RDialog from "@radix-ui/react-dialog";
import { TooltipRoot } from "@/components/ui/overlay";
import { Sidebar, SidebarContent, SIDEBAR_STORAGE_KEY } from "./sidebar";
import { Topbar } from "./topbar";
import { CommandPalette } from "./command-palette";

export function AppShell() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1");
  const mainRef = useRef<HTMLElement>(null);
  const location = useLocation();
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ container: mainRef });

  useEffect(() => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }, [location.pathname, reduced]);

  return (
    <TooltipRoot>
      <div className="ax-app">
        <div className="ax-ambient" aria-hidden />
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} />
        <div className="ax-main">
          <Topbar onOpenPalette={() => setPaletteOpen(true)} onOpenMobileNav={() => setNavDrawerOpen(true)} />
          <motion.div style={{ scaleX: scrollYProgress }} className="ax-progress" aria-hidden />
          <main id="main" ref={mainRef} className="ax-scroll scroll-smooth">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={location.pathname}
                className="ax-content"
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={{ duration: reduced ? 0.05 : 0.26, ease: [0.16, 1, 0.3, 1] }}
              >
                <Outlet />
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      <RDialog.Root open={navDrawerOpen} onOpenChange={setNavDrawerOpen}>
        <RDialog.Portal>
          <RDialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
          <RDialog.Content
            className="fixed inset-y-3 left-3 z-50 w-72 overflow-hidden rounded-3xl border border-hairline bg-sidebar shadow-[24px_0_64px_rgba(0,0,0,0.45)] outline-none"
            aria-label="Workspace Navigation"
          >
            <RDialog.Title className="sr-only">Workspace Navigation</RDialog.Title>
            <SidebarContent collapsed={false} onNavigate={() => setNavDrawerOpen(false)} />
          </RDialog.Content>
        </RDialog.Portal>
      </RDialog.Root>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </TooltipRoot>
  );
}

export default AppShell;
