/**
 * Torq.io‑exact Hero:
 *  - Full‑viewport canvas orb (absolute, behind everything)
 *  - Frosted "Gathering context…" pill floats at orb centre
 *  - Text block at BOTTOM‑LEFT, announcement card at BOTTOM‑RIGHT
 *  - Light & Dark support
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, ShieldCheck } from "lucide-react";

/* ───────────── Status pill cycling messages ───────────── */
const STATUS_PILLS = [
  "Gathering context...",
  "Mapping API surface...",
  "Verifying BOLA exploit...",
  "Masking stored evidence...",
  "Enforcing release gate...",
];

/* ═══════════════════════════════════════════════════════════
   ParticleOrb — full-viewport canvas (Torq's signature visual)
   ═══════════════════════════════════════════════════════════ */
function ParticleOrb({ isDark }: { isDark: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDarkRef = useRef(isDark);

  useEffect(() => {
    isDarkRef.current = isDark;
  }, [isDark]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0;
    let h = 0;
    let raf = 0;
    let angle = 0;

    /* Fibonacci sphere — 480 particles */
    const COUNT = 480;
    const phi = Math.PI * (3 - Math.sqrt(5));
    const pts: { x: number; y: number; z: number; r: number }[] = [];
    for (let i = 0; i < COUNT; i++) {
      const y = 1 - (i / (COUNT - 1)) * 2;
      const radius = Math.sqrt(1 - y * y);
      const theta = phi * i;
      pts.push({
        x: Math.cos(theta) * radius,
        y,
        z: Math.sin(theta) * radius,
        r: 0.9 + (i % 5) * 0.42,
      });
    }

    const resize = () => {
      /* Fill the canvas to its CSS size */
      w = canvas.offsetWidth;
      h = canvas.offsetHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      const dark = isDarkRef.current;
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      /* Centre the orb slightly above mid‑screen (Torq places it at ~40% from top) */
      const cy = h * 0.42;
      /* Radius fills ~38 % of the shorter viewport dimension */
      const R = Math.min(w, h) * 0.38;

      /* Soft radial glow behind the sphere */
      const bg = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R * 1.6);
      if (dark) {
        bg.addColorStop(0, "rgba(49, 130, 246, 0.18)");
        bg.addColorStop(0.5, "rgba(49, 205, 207, 0.07)");
        bg.addColorStop(1, "rgba(0, 0, 0, 0)");
      } else {
        bg.addColorStop(0, "rgba(2, 132, 199, 0.16)");
        bg.addColorStop(0.5, "rgba(109, 74, 255, 0.07)");
        bg.addColorStop(1, "rgba(248, 250, 252, 0)");
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      /* Rotate particles */
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const cosT = Math.cos(0.28);
      const sinT = Math.sin(0.28);

      const projected = pts.map((p) => {
        const rx = p.x * cosA - p.z * sinA;
        const rz = p.x * sinA + p.z * cosA;
        const ry = p.y * cosT - rz * sinT;
        const fz = p.y * sinT + rz * cosT;
        const scale = 2.4 / (2.4 - fz * 0.75);
        return { sx: cx + rx * R * scale, sy: cy + ry * R * scale, z: fz, size: p.r * scale };
      });
      projected.sort((a, b) => a.z - b.z);

      for (const pt of projected) {
        const alpha = Math.max(0.07, Math.min(0.9, (pt.z + 1.1) * 0.44));
        ctx.fillStyle = dark
          ? pt.z > 0.3 ? `rgba(215,235,255,${alpha})` : `rgba(130,165,220,${alpha * 0.6})`
          : pt.z > 0.3 ? `rgba(15,23,42,${alpha * 0.8})` : `rgba(51,65,85,${alpha * 0.4})`;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }

      /* Orbiting glowing comets */
      const drawComet = (offset: number, tilt: number, color: string) => {
        const t = angle * 1.9 + offset;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        const steps = 30;
        for (let i = 0; i < steps; i++) {
          const a0 = t - i * 0.055;
          const a1 = t - (i + 1) * 0.055;
          const x0 = Math.cos(a0) * R * 1.14;
          const y0 = Math.sin(a0) * R * 0.46;
          const x1 = Math.cos(a1) * R * 1.14;
          const y1 = Math.sin(a1) * R * 0.46;
          const fade = Math.pow(1 - i / steps, 2);
          ctx.strokeStyle = `rgba(${color},${fade * 0.88})`;
          ctx.lineWidth = 2.8 * (1 - i / steps) + 0.3;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
        const hx = Math.cos(t) * R * 1.14;
        const hy = Math.sin(t) * R * 0.46;
        const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, 20);
        g.addColorStop(0, dark ? "rgba(255,255,255,1)" : `rgba(${color},1)`);
        g.addColorStop(0.3, `rgba(${color},0.85)`);
        g.addColorStop(1, `rgba(${color},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(hx, hy, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      drawComet(0, -0.58, dark ? "120,185,255" : "2,132,199");
      drawComet(Math.PI * 1.05, 0.32, dark ? "143,245,255" : "109,74,255");
    };

    const loop = () => {
      angle += 0.0045;
      draw();
      raf = requestAnimationFrame(loop);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
    />
  );
}

/* ═══════════════════════════════════════════════════════════
   Hero section — mirrors Torq.io layout
   ═══════════════════════════════════════════════════════════ */
export function Hero({ isDark = true }: { isDark?: boolean }) {
  const [pillIdx, setPillIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setPillIdx((i) => (i + 1) % STATUS_PILLS.length), 2600);
    return () => clearInterval(id);
  }, []);

  return (
    <section
      className="relative flex min-h-dvh flex-col overflow-hidden transition-colors duration-300"
      style={{
        background: isDark
          ? "#000"
          : "radial-gradient(at 50% 0%, rgba(224,231,255,0.5) 0,transparent 55%),#f8fafc",
      }}
    >
      {/* ── Full-viewport particle orb canvas ── */}
      <div className="pointer-events-none absolute inset-0 z-0">
        <ParticleOrb isDark={isDark} />
      </div>

      {/* ── Frosted status pill centred on the orb (≈38 % from top) ── */}
      <div
        className="pointer-events-none absolute left-1/2 z-10"
        style={{ top: "calc(42vh - 24px)", transform: "translateX(-50%)" }}
      >
        <div
          className="rounded-xl px-4 py-2"
          style={{
            border: isDark ? "1px solid rgba(255,255,255,0.14)" : "1px solid rgba(15,23,42,0.1)",
            background: isDark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.82)",
            backdropFilter: "blur(16px)",
            boxShadow: isDark
              ? "0 8px 28px rgba(0,0,0,0.6)"
              : "0 8px 28px rgba(15,23,42,0.1)",
          }}
        >
          <AnimatePresence mode="wait">
            <motion.span
              key={pillIdx}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.25 }}
              className="block text-xs font-medium tracking-wide"
              style={{ color: isDark ? "rgba(255,255,255,0.88)" : "#0f172a" }}
            >
              {STATUS_PILLS[pillIdx]}
            </motion.span>
          </AnimatePresence>
        </div>
      </div>

      {/* ── Bottom content row (Torq layout) ── */}
      <div className="relative z-10 mt-auto w-full px-6 pb-14 lg:px-12 lg:pb-20">
        <div className="mx-auto flex max-w-[1360px] flex-col items-end justify-between gap-10 lg:flex-row">

          {/* Left: headline + sub + CTAs */}
          <div className="max-w-2xl">
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="mb-5 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-widest"
              style={{
                border: isDark ? "1px solid rgba(56,214,255,0.3)" : "1px solid rgba(109,74,255,0.25)",
                background: isDark ? "rgba(56,214,255,0.08)" : "rgba(109,74,255,0.07)",
                color: isDark ? "#38d6ff" : "#6d4aff",
              }}
            >
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ background: isDark ? "#38d6ff" : "#6d4aff", boxShadow: isDark ? "0 0 6px #38d6ff" : "0 0 6px #6d4aff" }}
              />
              AI Security Hyperautomation
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.08 }}
              className="font-display font-medium leading-[1.04] tracking-[-0.03em]"
              style={{
                fontSize: "clamp(2.5rem, 5.5vw, 4.5rem)",
                color: isDark ? "#ffffff" : "#0f172a",
              }}
            >
              Every release needs
              <br />
              assurance. Not every test
              <br />
              needs{" "}
              <span style={{ color: isDark ? "#38d6ff" : "#6d4aff" }}>a human.</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.16 }}
              className="mt-5 max-w-lg text-base leading-relaxed sm:text-lg"
              style={{ color: isDark ? "rgba(255,255,255,0.6)" : "#475569" }}
            >
              Autonomous security testing, exploit verification, and deterministic GO/NO‑GO release gates at machine speed.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.24 }}
              className="mt-8 flex flex-wrap items-center gap-3"
            >
              <Link
                to="/app/overview"
                className="inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold transition-all duration-200"
                style={{
                  background: isDark ? "#ffffff" : "#0f172a",
                  color: isDark ? "#000000" : "#ffffff",
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLAnchorElement).style.transform = "translateY(-2px)";
                  (e.currentTarget as HTMLAnchorElement).style.boxShadow = isDark
                    ? "0 0 32px rgba(255,255,255,0.3)"
                    : "0 0 32px rgba(15,23,42,0.3)";
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLAnchorElement).style.transform = "";
                  (e.currentTarget as HTMLAnchorElement).style.boxShadow = "";
                }}
              >
                Launch Console <ArrowUpRight size={14} />
              </Link>
              <Link
                to="/app/scans/new"
                className="inline-flex items-center rounded-full px-7 py-3 text-sm font-medium transition-all duration-200"
                style={{
                  border: isDark ? "1px solid rgba(255,255,255,0.2)" : "1px solid rgba(15,23,42,0.18)",
                  background: isDark ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.7)",
                  color: isDark ? "#ffffff" : "#0f172a",
                  backdropFilter: "blur(12px)",
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLAnchorElement).style.borderColor = isDark ? "rgba(255,255,255,0.4)" : "rgba(15,23,42,0.35)";
                  (e.currentTarget as HTMLAnchorElement).style.background = isDark ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.95)";
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLAnchorElement).style.borderColor = "";
                  (e.currentTarget as HTMLAnchorElement).style.background = "";
                }}
              >
                Explore Platform
              </Link>
            </motion.div>
          </div>

          {/* Right: Announcement card (Torq's bottom-right card) */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.3 }}
            className="w-full shrink-0 lg:w-auto"
          >
            <Link
              to="/app/owasp/web"
              className="group flex items-center gap-4 overflow-hidden rounded-2xl p-4 pr-5 transition-all duration-200"
              style={{
                border: isDark ? "1px solid rgba(255,255,255,0.18)" : "1px solid rgba(15,23,42,0.1)",
                background: isDark
                  ? "linear-gradient(135deg, rgba(10,61,122,0.75), rgba(14,77,164,0.55), rgba(10,13,35,0.85))"
                  : "linear-gradient(135deg, #e0f2fe, #eef2ff, #fff)",
                backdropFilter: "blur(20px)",
                boxShadow: isDark ? "none" : "0 12px 32px rgba(15,23,42,0.08)",
                maxWidth: "360px",
              }}
            >
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl"
                style={{
                  background: isDark ? "rgba(0,0,0,0.5)" : "#fff",
                  border: isDark ? "1px solid rgba(255,255,255,0.14)" : "1px solid rgba(15,23,42,0.1)",
                }}
              >
                <ShieldCheck size={26} style={{ color: isDark ? "#8ff5ff" : "#0284c7" }} />
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className="text-xs font-semibold uppercase tracking-widest"
                  style={{ color: isDark ? "rgba(255,255,255,0.5)" : "#64748b" }}
                >
                  Now Available
                </p>
                <p
                  className="mt-0.5 text-sm font-semibold leading-snug"
                  style={{ color: isDark ? "#ffffff" : "#0f172a" }}
                >
                  OWASP Web 2025 &amp; API 2023
                  <br />
                  <span
                    className="font-normal"
                    style={{ color: isDark ? "rgba(255,255,255,0.6)" : "#64748b" }}
                  >
                    Mapped per finding automatically
                  </span>
                </p>
              </div>
              <div
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105"
                style={{
                  background: isDark ? "#ffffff" : "#0f172a",
                  color: isDark ? "#000" : "#fff",
                }}
              >
                <ArrowUpRight size={13} />
              </div>
            </Link>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════
   Trust Marquee — text-only, Torq-style
   ═══════════════════════════════════════════════════════════ */
const TRUST_BADGES = [
  "OWASP WEB 2025",
  "OWASP API 2023",
  "DETERMINISTIC ENGINE",
  "MASKED EVIDENCE VAULT",
  "ATTACK PATH GRAPH",
  "CI/CD RELEASE GATE",
  "CONTINUOUS RETEST",
  "AI SECURITY HYPERAUTOMATION",
];

export function Marquee() {
  return (
    <section
      className="relative overflow-hidden py-8 transition-colors duration-300"
      style={{
        borderTop: "1px solid",
        borderBottom: "1px solid",
        borderColor: "rgba(255,255,255,0.08)",
      }}
    >
      <div className="dark:block hidden absolute inset-y-0 left-0 z-10 w-24 pointer-events-none"
        style={{ background: "linear-gradient(to right, #000, transparent)" }} />
      <div className="dark:block hidden absolute inset-y-0 right-0 z-10 w-24 pointer-events-none"
        style={{ background: "linear-gradient(to left, #000, transparent)" }} />
      <div className="marquee relative flex overflow-x-hidden">
        <div className="marquee-track flex items-center gap-16">
          {[...TRUST_BADGES, ...TRUST_BADGES, ...TRUST_BADGES].map((item, idx) => (
            <span
              key={idx}
              className="whitespace-nowrap font-display text-xs font-semibold tracking-[0.18em] transition-colors duration-200 dark:text-white/35 dark:hover:text-white/75 text-[#64748b] hover:text-[#0f172a]"
            >
              {item}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
