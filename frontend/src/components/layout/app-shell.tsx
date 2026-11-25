/**
 * Application shell: full-width canvas with Topbar primary navigation,
 * film grain and vignette overlays, global Ctrl+K, and slide-over workspace drawer.
 */
import { useEffect, useRef, useState } from "react";
import { Outlet } from "react-router-dom";
import { motion, useScroll } from "framer-motion";
import * as RDialog from "@radix-ui/react-dialog";
import { TooltipRoot } from "@/components/ui/overlay";
import { SidebarContent } from "./sidebar";
import { Topbar } from "./topbar";
import { CommandPalette } from "./command-palette";

export function AppShell() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ container: mainRef });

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

  return (
    <TooltipRoot>
      <div className="vignette-overlay" aria-hidden />
      <div className="grain-overlay" aria-hidden />

      <div className="relative z-10 flex h-dvh flex-col overflow-hidden">
        <Topbar
          onOpenPalette={() => setPaletteOpen(true)}
          onOpenMobileNav={() => setNavDrawerOpen(true)}
        />
        {/* Scroll Progress Indicator Bar */}
        <motion.div
          style={{ scaleX: scrollYProgress }}
          className="fixed top-14 left-0 right-0 z-40 h-[2.5px] origin-left bg-gradient-to-r from-accent via-blue-500 to-indigo-500 shadow-[0_0_12px_rgba(34,211,238,0.7)] pointer-events-none"
        />
        <main id="main" ref={mainRef} className="min-h-0 flex-1 overflow-y-auto scroll-smooth">
          <Outlet />
        </main>
      </div>

      {/* Slide-over Workspace Navigation Drawer */}
      <RDialog.Root open={navDrawerOpen} onOpenChange={setNavDrawerOpen}>
        <RDialog.Portal>
          <RDialog.Overlay className="fixed inset-0 z-50 bg-[#02060E]/50 backdrop-blur-sm" />
          <RDialog.Content
            className="fixed inset-y-0 left-0 z-50 w-72 border-r border-hairline bg-sidebar shadow-[24px_0_64px_rgba(0,0,0,0.35)] outline-none"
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


