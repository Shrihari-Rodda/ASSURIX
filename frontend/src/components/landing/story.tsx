/**
 * Torq.io-exact Story Sections
 * - Word-by-word gradient reveal on Statement
 * - Auto-rotating tabs with progress bar on Platform
 * - Staggered glass cards with glow hover
 * - Number counters on Promises
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useInView } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Filter,
  Radar,
  RefreshCw,
  ShieldAlert,
  Zap,
} from "lucide-react";

/* ═══════════════════════════════════════════════════════════
   1. Statement — word-by-word reveal (Torq's big quote)
   ═══════════════════════════════════════════════════════════ */

function WordReveal({ text, className = "" }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-10% 0px" });
  const words = text.split(" ");

  return (
    <span ref={ref} className={className}>
      {words.map((word, i) => (
        <motion.span
          key={i}
          initial={{ opacity: 0, y: 18, filter: "blur(4px)" }}
          animate={inView ? { opacity: 1, y: 0, filter: "blur(0px)" } : {}}
          transition={{ duration: 0.5, delay: i * 0.055, ease: [0.16, 1, 0.3, 1] }}
          style={{ display: "inline-block", marginRight: "0.28em" }}
        >
          {word}
        </motion.span>
      ))}
    </span>
  );
}

export function Statement() {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, margin: "-5%" });

  return (
    <section
      ref={ref}
      className="relative overflow-hidden py-28 transition-colors duration-300 dark:bg-black bg-[#f8fafc] lg:py-40"
      aria-label="Why Assurix"
    >
      {/* Background aurora blob */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[600px] w-[900px] -translate-x-1/2 -translate-y-1/2 opacity-30 dark:opacity-20"
        style={{
          background: "radial-gradient(ellipse at center, rgba(56,214,255,0.25) 0%, rgba(124,92,255,0.15) 45%, transparent 70%)",
          filter: "blur(80px)",
        }}
        aria-hidden
      />

      <div className="relative mx-auto max-w-[1100px] px-6 text-center">
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.5 }}
          className="mb-8 font-mono text-xs uppercase tracking-[0.2em] text-[#64748b] dark:text-white/40"
        >
          Why Assurix
        </motion.p>

        <blockquote className="font-display text-[clamp(1.75rem,3.6vw,3.2rem)] font-medium leading-[1.2] tracking-[-0.025em] text-[#334155] dark:text-white/90">
          <WordReveal text={"\u201cMost security tools hand you a list of guesses."} />
          {" "}
          <span style={{ color: "inherit" }}>
            <WordReveal
              text="ASSURIX hands you a decision"
              className="text-[#0f172a] dark:text-white font-semibold"
            />
          </span>
          {" "}
          <WordReveal text="— backed by" />
          {" "}
          <span>
            <WordReveal
              text="masked evidence"
              className="text-[#0284c7] dark:text-[#38d6ff]"
            />
          </span>
          {" "}
          <WordReveal text={"you can replay and a fix you can verify.\u201d"} />
        </blockquote>

        <motion.p
          initial={{ opacity: 0 }}
          animate={inView ? { opacity: 1 } : {}}
          transition={{ duration: 0.7, delay: 0.6 }}
          className="mt-8 font-mono text-xs uppercase tracking-[0.2em] text-[#64748b] dark:text-white/40"
        >
          Deterministic Release Security · Zero Claims Without Proof
        </motion.p>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════
   2. Promises — animated counter cards (Torq's 3-pillar section)
   ═══════════════════════════════════════════════════════════ */

function CounterNumber({ target, suffix = "" }: { target: number; suffix?: string }) {
  const [count, setCount] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });

  useEffect(() => {
    if (!inView) return;
    let start = 0;
    const duration = 1400;
    const step = 16;
    const increment = target / (duration / step);
    const timer = setInterval(() => {
      start += increment;
      if (start >= target) {
        setCount(target);
        clearInterval(timer);
      } else {
        setCount(Math.floor(start));
      }
    }, step);
    return () => clearInterval(timer);
  }, [inView, target]);

  return (
    <span ref={ref}>
      {count}
      {suffix}
    </span>
  );
}

const PILLARS = [
  {
    title: "Identify Actual Risk",
    desc: "Test object and function authorization, injection, mass assignment, and rate limits with deterministic templates.",
    icon: Radar,
    stat: 97,
    statSuffix: "%",
    statLabel: "noise suppressed",
    accent: "#0284c7",
    accentDark: "#38d6ff",
  },
  {
    title: "Investigate Faster",
    desc: "Every finding captures the decisive request, stored response, and masked tokens so anyone can replay the proof.",
    icon: FileSearch,
    stat: 10,
    statSuffix: "x",
    statLabel: "faster investigation",
    accent: "#6d4aff",
    accentDark: "#7c5cff",
  },
  {
    title: "Reduce Response Time",
    desc: "Enforce strict GO / NO-GO release gates and retest developer patches in seconds instead of waiting days.",
    icon: Zap,
    stat: 90,
    statSuffix: "%",
    statLabel: "faster releases",
    accent: "#059669",
    accentDark: "#2ee6a8",
  },
] as const;

export function Promises() {
  return (
    <section
      id="promises"
      className="relative border-t border-black/[0.07] bg-[#f8fafc] py-24 transition-colors duration-300 dark:border-white/[0.07] dark:bg-black lg:py-32"
    >
      <div className="mx-auto w-full max-w-[1360px] px-6 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.65 }}
          className="max-w-2xl"
        >
          <p className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-[#64748b] dark:text-white/40">
            The Platform
          </p>
          <h2 className="font-display text-[clamp(2rem,4.2vw,3.5rem)] font-medium leading-[1.08] tracking-[-0.03em] text-[#0f172a] dark:text-white">
            The Release Assurance You Were Promised
          </h2>
        </motion.div>

        <div className="mt-14 grid gap-6 lg:grid-cols-3">
          {PILLARS.map((item, i) => {
            const Icon = item.icon;
            return (
              <motion.article
                key={item.title}
                initial={{ opacity: 0, y: 40 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.65, delay: i * 0.12, ease: [0.16, 1, 0.3, 1] }}
                className="group relative overflow-hidden rounded-2xl border border-black/[0.07] bg-white p-8 transition-all duration-500 dark:border-white/[0.08] dark:bg-[#070910]"
                style={{ willChange: "transform" }}
                whileHover={{ y: -4, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] } }}
              >
                {/* Hover glow */}
                <div
                  className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                  style={{
                    background: `radial-gradient(400px circle at 50% 0%, ${item.accentDark}18, transparent 70%)`,
                  }}
                  aria-hidden
                />
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                  style={{ background: `linear-gradient(90deg, transparent, ${item.accentDark}60, transparent)` }}
                  aria-hidden
                />

                {/* Icon */}
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-xl"
                  style={{ background: `${item.accentDark}15`, border: `1px solid ${item.accentDark}30` }}
                >
                  <Icon size={22} style={{ color: item.accentDark }} className="dark:block hidden" />
                  <Icon size={22} style={{ color: item.accent }} className="dark:hidden" />
                </div>

                {/* Stat counter */}
                <div
                  className="mt-8 font-display text-5xl font-bold tracking-tight"
                  style={{ color: item.accentDark }}
                  aria-hidden
                >
                  <span className="dark:block hidden">
                    <CounterNumber target={item.stat} suffix={item.statSuffix} />
                  </span>
                  <span className="dark:hidden" style={{ color: item.accent }}>
                    <CounterNumber target={item.stat} suffix={item.statSuffix} />
                  </span>
                </div>
                <p className="mt-1 font-mono text-xs uppercase tracking-widest text-[#64748b] dark:text-white/40">
                  {item.statLabel}
                </p>

                <h3 className="mt-6 font-display text-xl font-semibold tracking-tight text-[#0f172a] dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#475569] dark:text-white/55">
                  {item.desc}
                </p>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════
   3. Platform — Auto-rotating tabs with progress bar
   ═══════════════════════════════════════════════════════════ */

const STAGES = [
  {
    id: "triage",
    title: "Triage",
    desc: "De-duplicate findings and suppress false positives. Prioritized verdicts focus on verified, exploitable risk.",
    to: "/app/findings",
  },
  {
    id: "manage",
    title: "Manage",
    desc: "Organize projects, assign ownership, and track remediation from a single source of truth.",
    to: "/app/projects",
  },
  {
    id: "investigate",
    title: "Investigate",
    desc: "Inspect exact HTTP requests, stored responses, and masked credentials behind every finding.",
    to: "/app/evidence",
  },
  {
    id: "respond",
    title: "Respond",
    desc: "Enforce deterministic GO / NO-GO release gates and run instant verification retests after fixes.",
    to: "/app/release-gate",
  },
  {
    id: "threat-hunt",
    title: "Threat Hunt",
    desc: "Connect exposed routes, broken access controls, and admin functions into full attack paths.",
    to: "/app/attack-paths",
  },
  {
    id: "report",
    title: "Report",
    desc: "Track coverage across OWASP Web 2025 and API 2023—untested controls are never marked passed.",
    to: "/app/reports",
  },
  {
    id: "context",
    title: "Context",
    desc: "Compare documented OpenAPI schemas against observed runtime traffic to catch shadow endpoints.",
    to: "/app/inventory",
  },
] as const;

const TAB_DURATION = 4000; // ms per tab auto-rotate

function StageVisual({ id }: { id: string }) {
  switch (id) {
    case "triage":
      return (
        <div className="space-y-3 font-mono text-xs">
          <div className="flex items-center justify-between text-[#64748b] dark:text-white/50">
            <span className="flex items-center gap-2 text-[#0284c7] dark:text-[#38d6ff]">
              <Filter size={14} /> Verified Findings Queue
            </span>
            <span className="text-[#059669] dark:text-[#2ee6a8]">Noise Suppressed</span>
          </div>
          {[
            { label: "GET /transactions/{id}", sub: "BOLA confirmed · Cross-tenant object access", badge: "CRITICAL", red: true },
            { label: "GET /healthz · Benign probe", sub: null, badge: "SUPPRESSED", red: false },
            { label: "GET /search · Safe query", sub: null, badge: "PASSED", red: false },
          ].map((row, i) => (
            <motion.div
              key={row.label}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.08, duration: 0.35 }}
              className={`flex items-center justify-between rounded-xl border p-4 ${
                row.red
                  ? "border-[#e11d48]/30 bg-[#e11d48]/10 dark:border-[#ff5c7a]/40 dark:bg-[#ff5c7a]/10"
                  : "border-black/10 bg-black/[0.02] opacity-60 dark:border-white/10 dark:bg-white/[0.02]"
              }`}
            >
              <div>
                <p className="font-semibold text-[#0f172a] dark:text-white">{row.label}</p>
                {row.sub && <p className="text-[11px] text-[#475569] dark:text-white/60">{row.sub}</p>}
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  row.red
                    ? "bg-[#e11d48] text-white dark:bg-[#ff5c7a]"
                    : "text-[#64748b] dark:text-white/50"
                }`}
              >
                {row.badge}
              </span>
            </motion.div>
          ))}
        </div>
      );
    case "manage":
      return (
        <div className="space-y-4 font-mono text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-black/10 bg-[#f8fafc] p-4 dark:border-white/10 dark:bg-white/[0.03]">
              <p className="text-[#64748b] dark:text-white/45">PROJECT</p>
              <p className="mt-1 font-display text-base font-semibold text-[#0f172a] dark:text-white">payments-api</p>
            </div>
            <div className="rounded-xl border border-black/10 bg-[#f8fafc] p-4 dark:border-white/10 dark:bg-white/[0.03]">
              <p className="text-[#64748b] dark:text-white/45">OPEN BLOCKERS</p>
              <p className="mt-1 font-display text-base font-semibold text-[#b45309] dark:text-[#ffc24d]">3 findings</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-black/10 bg-[#f8fafc] p-4 text-[#0f172a] dark:border-white/15 dark:bg-white/[0.03] dark:text-white/85">
            <CheckCircle2 size={16} className="shrink-0 text-[#0284c7] dark:text-[#31cdcf]" />
            <span>Tracked across scan history &amp; release candidates</span>
          </div>
        </div>
      );
    case "investigate":
      return (
        <div className="space-y-2.5 font-mono text-xs">
          {[
            { label: "REQUEST", value: "GET /transactions/8841 · Bearer ••••8f2a", accent: true },
            { label: "RESPONSE", value: '200 OK · {"owner": "user_2207"}', warn: true },
            { label: "VERDICT", value: "Failed · Secret fields masked", danger: true },
          ].map((row, i) => (
            <motion.div
              key={row.label}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.1, duration: 0.35 }}
              className={`rounded-lg border p-3 ${
                row.danger
                  ? "border-[#e11d48]/30 bg-[#e11d48]/10 dark:border-[#ff5c7a]/40 dark:bg-[#ff5c7a]/10 text-[#0f172a] dark:text-white"
                  : row.warn
                  ? "border-black/10 bg-[#f8fafc] text-[#b45309] dark:border-white/10 dark:bg-white/[0.02] dark:text-[#ffc24d]"
                  : "border-black/10 bg-[#f8fafc] text-[#0f172a] dark:border-white/10 dark:bg-white/[0.02] dark:text-white/80"
              }`}
            >
              <span className={`font-bold ${row.danger ? "text-[#e11d48] dark:text-[#ff5c7a]" : "text-[#0284c7] dark:text-[#8ff5ff]"}`}>
                {row.label}{" "}
              </span>
              {row.value}
            </motion.div>
          ))}
        </div>
      );
    case "respond":
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-[#e11d48]/35 bg-[#e11d48]/10 p-5 dark:border-[#ff5c7a]/45 dark:bg-[#ff5c7a]/10">
            <div>
              <p className="font-mono text-[11px] uppercase text-[#e11d48] dark:text-[#ff5c7a]">Release Candidate 4.18</p>
              <p className="mt-1 font-display text-2xl font-semibold text-[#0f172a] dark:text-white">NO-GO</p>
            </div>
            <ShieldAlert size={28} className="text-[#e11d48] dark:text-[#ff5c7a]" />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-black/10 bg-[#f8fafc] p-3.5 font-mono text-xs text-[#059669] dark:border-white/10 dark:bg-white/[0.02] dark:text-[#2ee6a8]">
            <span>One-click retest ready on patch</span>
            <RefreshCw size={14} />
          </div>
        </div>
      );
    case "threat-hunt":
      return (
        <div className="space-y-2.5 font-mono text-xs">
          {[
            { n: "01", label: "Entry Route:", value: "/transactions/{id}", color: "#0284c7", colorDark: "#8ff5ff" },
            { n: "02", label: "Broken Access:", value: "Token reuse on /admin/users", color: "#6d4aff", colorDark: "#7c5cff" },
            { n: "03", label: "Impact:", value: "Privileged data exposure", color: "#e11d48", colorDark: "#ff80cc" },
          ].map((row, i) => (
            <motion.div
              key={row.n}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.1, duration: 0.35 }}
              className={`rounded-lg border p-3 text-[#0f172a] dark:text-white/80 ${
                i === 2
                  ? "border-[#e11d48]/30 bg-[#e11d48]/10 dark:border-[#ff27a8]/40 dark:bg-[#ff27a8]/10 font-semibold"
                  : "border-black/10 bg-[#f8fafc] dark:border-white/10 dark:bg-white/[0.03]"
              }`}
            >
              {row.n} · {row.label}{" "}
              <span className="hidden dark:inline" style={{ color: row.colorDark }}>{row.value}</span>
              <span className="dark:hidden" style={{ color: row.color }}>{row.value}</span>
            </motion.div>
          ))}
        </div>
      );
    case "report":
      return (
        <div className="grid grid-cols-2 gap-4">
          <div className="rounded-xl border border-black/10 bg-[#f8fafc] p-5 text-center dark:border-white/10 dark:bg-white/[0.03]">
            <p className="font-mono text-xs text-[#64748b] dark:text-white/50">OWASP Web 2025</p>
            <p className="mt-2 font-display text-3xl font-bold text-[#0284c7] dark:text-[#8ff5ff]">10 / 10</p>
          </div>
          <div className="rounded-xl border border-black/10 bg-[#f8fafc] p-5 text-center dark:border-white/10 dark:bg-white/[0.03]">
            <p className="font-mono text-xs text-[#64748b] dark:text-white/50">OWASP API 2023</p>
            <p className="mt-2 font-display text-3xl font-bold text-[#6d4aff] dark:text-[#7c5cff]">10 / 10</p>
          </div>
        </div>
      );
    default:
      return (
        <div className="space-y-3 font-mono text-xs">
          <div className="flex items-center justify-between rounded-xl border border-black/10 bg-[#f8fafc] p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <span className="text-[#0f172a] dark:text-white">Documented OpenAPI Routes</span>
            <span className="text-[#059669] dark:text-[#2ee6a8]">Synced</span>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-[#b45309]/30 bg-[#b45309]/10 p-4 dark:border-[#ffc24d]/40 dark:bg-[#ffc24d]/10">
            <span className="text-[#0f172a] dark:text-white">/admin/users · Observed</span>
            <span className="text-[#b45309] dark:text-[#ffc24d]">Undocumented</span>
          </div>
        </div>
      );
  }
}

export function Platform() {
  const [activeIdx, setActiveIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const progressRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const inView = useInView(sectionRef, { once: false, margin: "-20%" });

  const startCycle = () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (progressRef.current) clearInterval(progressRef.current);

    setProgress(0);
    const startTime = Date.now();

    progressRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      setProgress(Math.min((elapsed / TAB_DURATION) * 100, 100));
    }, 50);

    intervalRef.current = setInterval(() => {
      setActiveIdx((i) => (i + 1) % STAGES.length);
      setProgress(0);
      const t = Date.now();
      if (progressRef.current) clearInterval(progressRef.current);
      progressRef.current = setInterval(() => {
        const el = Date.now() - t;
        setProgress(Math.min((el / TAB_DURATION) * 100, 100));
      }, 50);
    }, TAB_DURATION);
  };

  useEffect(() => {
    if (inView && !paused) {
      startCycle();
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (progressRef.current) clearInterval(progressRef.current);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (progressRef.current) clearInterval(progressRef.current);
    };
  }, [inView, paused]);

  const handleTabClick = (idx: number) => {
    setPaused(true);
    setActiveIdx(idx);
    setProgress(0);
  };

  const current = STAGES[activeIdx];

  return (
    <section
      ref={sectionRef}
      id="workflow-tabs"
      className="relative border-t border-black/[0.07] bg-[#f8fafc] py-24 transition-colors duration-300 dark:border-white/[0.07] dark:bg-black lg:py-32"
      aria-label="Platform Workflow"
    >
      <div className="mx-auto w-full max-w-[1360px] px-6 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.6 }}
          className="max-w-2xl"
        >
          <p className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-[#64748b] dark:text-white/40">
            Platform Workflow
          </p>
          <h2 className="font-display text-[clamp(2rem,4.2vw,3.5rem)] font-medium leading-[1.08] tracking-[-0.03em] text-[#0f172a] dark:text-white">
            From scan to signed-off release.
          </h2>
        </motion.div>

        {/* Horizontal Tab Bar with progress underline */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="mt-10 flex flex-wrap items-center gap-1"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => { setPaused(false); startCycle(); }}
        >
          {STAGES.map((stage, idx) => {
            const active = idx === activeIdx;
            return (
              <div key={stage.id} className="relative">
                <button
                  type="button"
                  onClick={() => handleTabClick(idx)}
                  className={`relative rounded-full px-5 py-2.5 text-sm font-medium transition-all duration-300 ${
                    active
                      ? "bg-[#0f172a] text-white dark:bg-white dark:text-black"
                      : "text-[#475569] hover:text-[#0f172a] dark:text-white/50 dark:hover:text-white"
                  }`}
                >
                  {stage.title}
                  {/* Progress arc under active tab */}
                  {active && (
                    <motion.span
                      className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[#0284c7] dark:bg-[#38d6ff] opacity-0"
                      animate={{ opacity: 0 }}
                    />
                  )}
                </button>
                {/* Progress bar below active tab */}
                {active && !paused && (
                  <div className="absolute bottom-0 left-3 right-3 h-[2px] overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                    <motion.div
                      className="h-full rounded-full bg-[#0284c7] dark:bg-[#38d6ff]"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </motion.div>

        {/* Content Panel */}
        <div className="mt-8 grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={current.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              >
                <span className="font-mono text-xs uppercase tracking-widest text-[#0284c7] dark:text-[#31cdcf]">
                  0{activeIdx + 1} · {current.title}
                </span>
                <h3 className="mt-3 font-display text-3xl font-medium tracking-tight text-[#0f172a] dark:text-white sm:text-4xl">
                  {current.title}
                </h3>
                <p className="mt-4 text-base leading-relaxed text-[#475569] dark:text-white/60">
                  {current.desc}
                </p>
                <Link
                  to={current.to}
                  className="mt-7 inline-flex items-center gap-2 rounded-full border border-black/15 px-5 py-2.5 text-xs font-semibold text-[#0f172a] transition-colors hover:border-black/35 hover:bg-black/[0.04] dark:border-white/20 dark:text-white dark:hover:border-white/50 dark:hover:bg-white/[0.06]"
                >
                  Open {current.title} <ArrowRight size={13} />
                </Link>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="lg:col-span-7">
            <div
              className="relative overflow-hidden rounded-2xl border border-black/[0.07] bg-white p-6 shadow-[0_20px_60px_rgba(15,23,42,0.06)] dark:border-white/[0.1] dark:bg-[#070910] dark:shadow-[0_24px_80px_rgba(0,0,0,0.85)] sm:p-8"
            >
              {/* Scanline sweep */}
              <div className="scanline pointer-events-none" aria-hidden />
              <AnimatePresence mode="wait">
                <motion.div
                  key={current.id}
                  initial={{ opacity: 0, y: 12, filter: "blur(4px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -12, filter: "blur(4px)" }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                >
                  <StageVisual id={current.id} />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
