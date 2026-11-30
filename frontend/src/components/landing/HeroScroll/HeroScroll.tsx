import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { ArrowUpRight } from "lucide-react";
import {
  HERO_CARD,
  HERO_COPY,
  SHOW_HERO_CARD,
  TOTAL_HERO_SECONDS,
} from "./hero.config";
import { HeroChips, type HeroChipsHandle } from "./HeroChips";
import { HeroScene } from "./HeroScene";
import "./HeroScroll.css";

export function HeroScroll() {
  const wrapperRef = useRef<HTMLElement>(null);
  const chipsRef = useRef<HeroChipsHandle>(null);
  const progressRef = useRef(0);
  const pausedRef = useRef(false);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  const [sceneReady, setSceneReady] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false,
  );
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );

  const handleSceneReady = useCallback(() => setSceneReady(true), []);

  useEffect(() => {
    let active = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (active) setFontsReady(true);
      });
    } else {
      setFontsReady(true);
    }

    const mqMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => setReducedMotion(mqMotion.matches);
    const onResize = () => setIsMobile(window.innerWidth < 768);
    mqMotion.addEventListener("change", onMotion);
    window.addEventListener("resize", onResize);
    return () => {
      active = false;
      mqMotion.removeEventListener("change", onMotion);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  const stageReady = sceneReady && fontsReady;

  useLayoutEffect(() => {
    if (reducedMotion) {
      progressRef.current = 0.64;
      chipsRef.current?.update(0.64, window.innerWidth < 768);
      return;
    }

    const state = { progress: 0 };
    const tl = gsap.timeline({ repeat: -1, paused: true });
    tl.to(state, {
      progress: 1,
      duration: TOTAL_HERO_SECONDS,
      ease: "none",
      onUpdate: () => {
        const p = tl.progress();
        progressRef.current = p;
        chipsRef.current?.update(p, window.innerWidth < 768);
      },
    });
    tlRef.current = tl;
    chipsRef.current?.update(0, window.innerWidth < 768);

    if (stageReady && !pausedRef.current) {
      tl.play(0);
    }

    return () => {
      tl.kill();
      tlRef.current = null;
    };
  }, [reducedMotion, stageReady]);

  // Pause & resume when tab is hidden or hero is scrolled out of view
  useEffect(() => {
    if (reducedMotion || !wrapperRef.current) return;

    let inView = true;
    let tabVisible = !document.hidden;

    const syncPlayback = () => {
      const shouldPause = !inView || !tabVisible;
      pausedRef.current = shouldPause;
      const tl = tlRef.current;
      if (!tl) return;
      if (shouldPause) {
        tl.pause();
      } else if (stageReady) {
        tl.resume();
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        syncPlayback();
      },
      { threshold: 0.05 },
    );
    observer.observe(wrapperRef.current);

    const onVisibility = () => {
      tabVisible = !document.hidden;
      syncPlayback();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reducedMotion, stageReady]);

  return (
    <section
      ref={wrapperRef}
      className="hero-scroll-wrapper"
      aria-label="Assurix Hero"
    >
      <div
        className="hero-scroll-stage"
        style={{ opacity: stageReady ? 1 : 0 }}
      >
        {/* z-0: Three.js WebGL Particle/Sphere/Warp Canvas */}
        <HeroScene
          progressRef={progressRef}
          pausedRef={pausedRef}
          isMobile={isMobile}
          reducedMotion={reducedMotion}
          onReady={handleSceneReady}
        />

        {/* z-2: DOM Cards, Bokeh, Tiles, Orbit Rings & Chips */}
        <HeroChips ref={chipsRef} isMobile={isMobile} />

        {/* z-2: Bottom readability scrim */}
        <div className="hero-bottom-scrim" aria-hidden />

        {/* z-3: Fixed Headline Block (bottom-left) */}
        <div className="hero-headline-block">
          <p className="hero-eyebrow">{HERO_COPY.eyebrow}</p>
          <h1 className="hero-headline">
            <span className="hero-headline-line">{HERO_COPY.headlineLine1}</span>
            <span className="hero-headline-line">
              {HERO_COPY.headlineLine2Prefix}
              <span className="text-[#38d6ff]">
                {HERO_COPY.headlineLine2Accent}
              </span>
            </span>
          </h1>
          <p className="hero-subtext">{HERO_COPY.subtext}</p>
        </div>

        {/* z-3: Fixed Release Gate Card (bottom-right) */}
        {SHOW_HERO_CARD && (
          <Link to={HERO_CARD.to} className="hero-announcement group">
            <div className="min-w-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8ff5ff]">
                {HERO_CARD.label}
              </span>
              <p className="mt-0.5 truncate text-sm font-bold text-white sm:text-base">
                {HERO_CARD.title}
              </p>
            </div>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/15 bg-black/70 text-white transition-transform duration-200 group-hover:scale-105">
              <ArrowUpRight size={15} />
            </span>
          </Link>
        )}
      </div>
    </section>
  );
}
