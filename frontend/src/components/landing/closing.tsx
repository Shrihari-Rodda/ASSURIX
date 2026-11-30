/**
 * Torq.io-exact Closing CTA + Footer
 * - Animated gradient orb background
 * - Headline word-reveal on scroll
 * - Giant etched wordmark
 */
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { motion } from "framer-motion";
import { ArrowRight, ShieldCheck } from "lucide-react";

export function FinalCta() {
  return (
    <section
      id="launch"
      className="relative overflow-hidden border-t border-black/[0.07] bg-[#f8fafc] transition-colors duration-300 dark:border-white/[0.07] dark:bg-black"
    >
      {/* Background aurora */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[500px] w-[900px] -translate-x-1/2 -translate-y-1/2"
        style={{
          background: "radial-gradient(ellipse at center, rgba(49,205,207,0.12) 0%, rgba(124,92,255,0.1) 45%, transparent 70%)",
          filter: "blur(80px)",
        }}
        aria-hidden
      />

      <div className="relative mx-auto w-full max-w-[1360px] px-6 py-32 text-center lg:px-10 lg:py-44">
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.5 }}
          className="mb-7 font-mono text-xs uppercase tracking-[0.2em] text-[#64748b] dark:text-white/40"
        >
          Get Started
        </motion.p>

        <motion.h2
          initial={{ opacity: 0, y: 28 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto max-w-4xl font-display text-[clamp(2.4rem,5.5vw,4.8rem)] font-medium leading-[1.02] tracking-[-0.04em] text-[#0f172a] dark:text-white"
        >
          Make every release decision{" "}
          <span
            style={{
              background: "linear-gradient(100deg, #0284c7, #6d4aff)",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
            }}
          >
            inspectable.
          </span>
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.65, delay: 0.1 }}
          className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[#475569] dark:text-white/55 sm:text-lg"
        >
          Open the workspace, point it at an authorized target, run deterministic checks, and read the masked evidence.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="mt-10 flex flex-wrap justify-center gap-4"
        >
          <Link
            to="/app/overview"
            className="inline-flex items-center gap-2 rounded-full bg-[#0f172a] px-8 py-3.5 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#1e293b] hover:shadow-[0_0_30px_rgba(15,23,42,0.4)] dark:bg-white dark:text-black dark:hover:bg-white/90 dark:hover:shadow-[0_0_30px_rgba(255,255,255,0.3)]"
          >
            Launch Console <ArrowRight size={15} />
          </Link>
          <Link
            to="/app/scans/new"
            className="rounded-full border border-black/15 bg-white px-8 py-3.5 text-sm font-medium text-[#0f172a] transition-all duration-300 hover:border-black/35 hover:bg-[#f1f5f9] dark:border-white/20 dark:bg-white/[0.04] dark:text-white dark:hover:border-white/40 dark:hover:bg-white/[0.08]"
          >
            Start a Scan
          </Link>
        </motion.div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════
   Footer
   ═══════════════════════════════════════════════════════════ */

const COLS: [string, [string, string][]][] = [
  [
    "Product",
    [
      ["Assessment Engine", "#workflow-tabs"],
      ["Evidence Vault", "/app/evidence"],
      ["Attack Paths", "/app/attack-paths"],
      ["Release Gate", "/app/release-gate"],
    ],
  ],
  [
    "Workspace",
    [
      ["Overview", "/app/overview"],
      ["Projects", "/app/projects"],
      ["Findings", "/app/findings"],
      ["Reports", "/app/reports"],
    ],
  ],
  [
    "Standards",
    [
      ["OWASP Web 2025", "/app/owasp/web"],
      ["OWASP API 2023", "/app/owasp/api"],
      ["API Inventory", "/app/inventory"],
      ["Retesting", "/app/retest"],
    ],
  ],
  [
    "Trust",
    [
      ["Architecture", "#trust-model"],
      ["Masked Secrets", "#proof"],
      ["AI & Providers", "/app/settings"],
    ],
  ],
];

export function SiteFooter() {
  const wordmarkRef = useRef<HTMLDivElement>(null);
  const shineRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const target = wordmarkRef.current;
    const shine = shineRef.current;
    if (!target || !shine) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let intervalId: ReturnType<typeof setInterval> | null = null;
    let hasEntered = false;

    const runSweep = () => {
      gsap.fromTo(
        shine,
        { backgroundPosition: "120% 0%" },
        { backgroundPosition: "-120% 0%", duration: 2.2, ease: "power2.inOut" },
      );
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !hasEntered) {
          hasEntered = true;
          runSweep();
          intervalId = setInterval(runSweep, 6000);
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(target);

    return () => {
      observer.disconnect();
      if (intervalId) clearInterval(intervalId);
      gsap.killTweensOf(shine);
    };
  }, []);

  return (
    <footer className="relative overflow-hidden border-t border-black/[0.07] bg-white transition-colors duration-300 dark:border-white/[0.07] dark:bg-black">
      <div className="mx-auto grid w-full max-w-[1360px] gap-12 px-6 py-16 lg:grid-cols-[1.4fr_repeat(4,1fr)] lg:px-10">
        <div>
          <div className="flex items-center gap-2 text-[#0f172a] dark:text-white">
            <ShieldCheck size={20} className="text-[#0284c7] dark:text-[#31cdcf]" />
            <span className="font-display text-lg font-bold tracking-[0.06em]">assurix</span>
            <span className="font-mono text-sm font-bold text-[#0f172a]/40 dark:text-white/60">=</span>
          </div>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#475569] dark:text-white/50">
            Release security assurance for web and API teams. Evidence-backed findings, deterministic GO / NO-GO decisions.
          </p>
        </div>

        {COLS.map(([title, links]) => (
          <div key={title}>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#64748b] dark:text-white/40">
              {title}
            </p>
            <ul className="mt-4 space-y-2.5 text-sm">
              {links.map(([label, href]) => (
                <li key={label}>
                  {href.startsWith("/") ? (
                    <Link to={href} className="text-[#475569] transition-colors hover:text-[#0f172a] dark:text-white/55 dark:hover:text-white">
                      {label}
                    </Link>
                  ) : (
                    <a href={href} className="text-[#475569] transition-colors hover:text-[#0f172a] dark:text-white/55 dark:hover:text-white">
                      {label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* Backdrop aurora for glass wordmark */}
      <div
        className="pointer-events-none absolute bottom-0 left-[15%] h-[260px] w-[60vw] rounded-full"
        style={{
          background: "radial-gradient(circle, rgba(34,211,238,0.28) 0%, transparent 70%)",
          filter: "blur(80px)",
        }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute bottom-0 right-[12%] h-[260px] w-[60vw] rounded-full"
        style={{
          background: "radial-gradient(circle, rgba(120,90,255,0.22) 0%, transparent 70%)",
          filter: "blur(80px)",
        }}
        aria-hidden
      />

      {/* Giant Frosted-Glass Wordmark */}
      <div ref={wordmarkRef} className="footer-glass-wordmark-wrap">
        <div className="footer-glass-wordmark">
          <span className="footer-glass-wordmark-glow" aria-hidden>
            ASSURIX
          </span>
          <span className="footer-glass-wordmark-body">ASSURIX</span>
          <span ref={shineRef} className="footer-glass-wordmark-shine" aria-hidden>
            ASSURIX
          </span>
        </div>
      </div>

      <div className="relative border-t border-black/[0.07] dark:border-white/[0.07]">
        <div className="mx-auto flex w-full max-w-[1360px] flex-wrap justify-between gap-4 px-6 py-5 font-mono text-xs text-[#64748b] dark:text-white/35 lg:px-10">
          <span>© 2026 ASSURIX. ALL RIGHTS RESERVED.</span>
          <span>AUTHORISED TESTING ONLY</span>
        </div>
      </div>
    </footer>
  );
}
