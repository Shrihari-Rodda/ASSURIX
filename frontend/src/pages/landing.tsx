/**
 * ASSURIX public landing page: Torq-inspired scroll-animated showcase
 * supporting both Light and Dark themes (synced with workspace theme).
 */
import { useEffect, useState } from "react";
import { motion, useScroll, useSpring } from "framer-motion";
import { SiteHeader } from "@/components/landing/site-header";
import { Marquee } from "@/components/landing/hero";
import { HeroScroll } from "@/components/landing/HeroScroll/HeroScroll";
import { Promises, Platform, Statement } from "@/components/landing/story";
import { Architecture, AttackPaths, Evidence, Verdict } from "@/components/landing/proof";
import { FinalCta, SiteFooter } from "@/components/landing/closing";

const THEME_KEY = "assurix.theme.v2";

export default function LandingPage() {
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

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.4 });

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#f8fafc] font-sans text-base text-[#0f172a] transition-colors duration-300 dark:bg-black dark:text-white">
      <motion.div
        style={{ scaleX: progress }}
        className="fixed inset-x-0 top-0 z-[90] h-[3px] origin-left bg-gradient-to-r from-[#0284c7] via-[#6d4aff] to-[#059669] dark:from-[#31cdcf] dark:via-[#ff27a8] dark:to-[#2ee6a8]"
        aria-hidden
      />
      <SiteHeader theme={theme} onToggleTheme={toggleTheme} />
      <main>
        <HeroScroll />
        <Marquee />
        <Statement />
        <Promises />
        <Platform />
        <AttackPaths />
        <Evidence />
        <Verdict />
        <Architecture />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  );
}
