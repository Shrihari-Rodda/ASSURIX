/**
 * Torq.io-exact Proof Sections
 * - Attack path with animated path draw + glowing nodes
 * - Evidence terminal with typewriter line reveal
 * - Verdict with animated state transition
 * - Architecture with staggered border-top cards
 */
import { useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, LockKeyhole, RefreshCw, Terminal } from "lucide-react";

/* ═══════════════════════════════════════════════════════════
   1. Attack Paths — animated SVG graph with glowing nodes
   ═══════════════════════════════════════════════════════════ */

const NODES = [
  { x: 60,  y: 310, label: "Entry" },
  { x: 215, y: 195, label: "Exposed route" },
  { x: 380, y: 280, label: "Broken access" },
  { x: 410, y: 95,  label: "Token reuse" },
  { x: 585, y: 190, label: "Admin function" },
  { x: 740, y: 105, label: "Privileged data" },
  { x: 745, y: 310, label: "Impact" },
] as const;

const EDGES: { a: number; b: number; confirmed: boolean }[] = [
  { a: 0, b: 1, confirmed: true },
  { a: 1, b: 2, confirmed: true },
  { a: 2, b: 4, confirmed: true },
  { a: 1, b: 3, confirmed: false },
  { a: 3, b: 4, confirmed: false },
  { a: 4, b: 5, confirmed: false },
  { a: 4, b: 6, confirmed: true },
];

export function AttackPaths() {
  return (
    <section
      id="attack-paths"
      className="relative border-t border-black/[0.07] bg-[#f8fafc] py-24 transition-colors duration-300 dark:border-white/[0.07] dark:bg-black lg:py-32"
      aria-label="Attack paths"
    >
      <div className="mx-auto grid w-full max-w-[1360px] items-center gap-14 px-6 lg:grid-cols-[0.85fr_1.15fr] lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        >
          <p className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-[#64748b] dark:text-white/40">
            Attack Graph
          </p>
          <h2 className="font-display text-[clamp(2rem,4.4vw,3.8rem)] font-medium leading-[1.06] tracking-[-0.03em] text-[#0f172a] dark:text-white">
            Understand how weaknesses combine.
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-[#475569] dark:text-white/60">
            One finding is a problem. Three that connect are a route to your data. ASSURIX maps the chain and separates confirmed paths from potential ones.
          </p>
          <div className="mt-7 flex gap-6 font-mono text-xs text-[#64748b] dark:text-white/55">
            <span className="flex items-center gap-2">
              <span className="h-0.5 w-6 bg-[#0284c7] dark:bg-[#31cdcf]" /> Confirmed
            </span>
            <span className="flex items-center gap-2">
              <span className="h-0.5 w-6 border-b border-dashed border-[#6d4aff] dark:border-[#7c5cff]" /> Potential
            </span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          className="relative overflow-hidden rounded-2xl border border-black/[0.08] bg-[#0b1124] p-5 shadow-[0_20px_60px_rgba(15,23,42,0.12)] dark:border-white/[0.1] dark:bg-[#070910] md:p-8"
        >
          {/* Glow behind graph */}
          <div
            className="pointer-events-none absolute left-1/2 top-1/2 h-[200px] w-[400px] -translate-x-1/2 -translate-y-1/2 opacity-30"
            style={{ background: "radial-gradient(ellipse, rgba(49,205,207,0.3) 0%, transparent 70%)", filter: "blur(40px)" }}
            aria-hidden
          />

          <svg viewBox="0 0 800 380" className="relative h-auto w-full" role="img" aria-label="Attack path graph">
            <defs>
              <linearGradient id="pathGrad" x1="0" x2="1">
                <stop offset="0%" stopColor="#31cdcf" />
                <stop offset="100%" stopColor="#ff27a8" />
              </linearGradient>
              <filter id="nodeGlow">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>

            {EDGES.map((e, i) => {
              const a = NODES[e.a];
              const b = NODES[e.b];
              return e.confirmed ? (
                <motion.line
                  key={i}
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  stroke="url(#pathGrad)"
                  strokeWidth="2.5"
                  initial={{ pathLength: 0, opacity: 0 }}
                  whileInView={{ pathLength: 1, opacity: 1 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{ duration: 1, delay: 0.1 + i * 0.1, ease: "easeInOut" }}
                />
              ) : (
                <motion.line
                  key={i}
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  stroke="#7c5cff"
                  strokeWidth="1.5"
                  strokeDasharray="6 5"
                  initial={{ opacity: 0 }}
                  whileInView={{ opacity: 0.6 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{ duration: 0.6, delay: 0.2 + i * 0.08 }}
                />
              );
            })}

            {NODES.map((n, i) => {
              const isImpact = i === NODES.length - 1;
              return (
                <motion.g
                  key={n.label}
                  initial={{ opacity: 0, scale: 0.5 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{ duration: 0.5, delay: 0.15 + i * 0.08, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: `${n.x}px ${n.y}px` }}
                >
                  <circle
                    cx={n.x} cy={n.y} r="26"
                    fill="#070910"
                    stroke={isImpact ? "#ff5c7a" : "#31cdcf"}
                    strokeWidth="2"
                    filter="url(#nodeGlow)"
                  />
                  <circle cx={n.x} cy={n.y} r="6" fill={isImpact ? "#ff5c7a" : "#8ff5ff"} />
                  <text x={n.x} y={n.y + 44} textAnchor="middle" fill="#94a3b8" fontSize="12" fontFamily="monospace">
                    {n.label}
                  </text>
                </motion.g>
              );
            })}
          </svg>
        </motion.div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════
   2. Evidence — typewriter terminal reveal
   ═══════════════════════════════════════════════════════════ */

const EVIDENCE = [
  { tag: "Test setup",       text: "Requester user_1043 asks for an order owned by user_2207.",              tone: "text-[#64748b] dark:text-white/55" },
  { tag: "Decisive request", text: "GET /transactions/8841   Authorization: Bearer ••••••••8f2a",            tone: "text-[#0284c7] dark:text-[#8ff5ff]" },
  { tag: "Stored response",  text: '200 OK  { "owner": "user_2207", "amount": ••••• }',                      tone: "text-[#b45309] dark:text-[#ffc24d]" },
  { tag: "Expected",         text: "403 Forbidden for a different owner.",                                    tone: "text-[#64748b] dark:text-white/55" },
  { tag: "Verdict",          text: "FAILED · Broken object-level authorization (API1:2023)",                  tone: "font-semibold text-[#e11d48] dark:text-[#ff5c7a]" },
];

export function Evidence() {
  return (
    <section
      id="proof"
      className="relative border-t border-black/[0.07] bg-[#f8fafc] py-24 transition-colors duration-300 dark:border-white/[0.07] dark:bg-black lg:py-32"
      aria-label="Evidence"
    >
      <div className="mx-auto grid w-full max-w-[1360px] items-center gap-14 px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-10">
        {/* Terminal panel */}
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="order-2 overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_20px_60px_rgba(15,23,42,0.06)] dark:border-white/[0.1] dark:bg-[#070910] dark:shadow-none lg:order-1"
        >
          {/* Terminal title bar */}
          <div className="flex items-center gap-2 border-b border-black/[0.07] bg-[#f1f5f9] px-5 py-3 dark:border-white/[0.07] dark:bg-white/[0.03]">
            <span className="h-3 w-3 rounded-full bg-[#ff5c7a]" />
            <span className="h-3 w-3 rounded-full bg-[#ffc24d]" />
            <span className="h-3 w-3 rounded-full bg-[#2ee6a8]" />
            <span className="ml-3 flex items-center gap-2 font-mono text-xs text-[#64748b] dark:text-white/45">
              <Terminal size={12} className="text-[#0284c7] dark:text-[#31cdcf]" />
              evidence_vault · finding-8841.log
            </span>
            <span className="ml-auto font-mono text-xs text-[#0284c7] dark:text-[#31cdcf]">Secrets Masked</span>
          </div>

          <div className="space-y-5 p-6 font-mono text-xs">
            {EVIDENCE.map((line, i) => (
              <motion.div
                key={line.tag}
                initial={{ opacity: 0, x: -14, filter: "blur(3px)" }}
                whileInView={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.45, delay: i * 0.1, ease: [0.16, 1, 0.3, 1] }}
              >
                <p className="mb-1 font-sans text-[11px] font-semibold text-[#0284c7] dark:text-[#31cdcf]">
                  {line.tag}
                </p>
                <p className={`${line.tone} whitespace-pre-wrap break-words`}>{line.text}</p>
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* Copy */}
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.7, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="order-1 lg:order-2"
        >
          <p className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-[#64748b] dark:text-white/40">
            Evidence Vault
          </p>
          <h2 className="font-display text-[clamp(2rem,4.4vw,3.8rem)] font-medium leading-[1.06] tracking-[-0.03em] text-[#0f172a] dark:text-white">
            No claim without proof.
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-[#475569] dark:text-white/60">
            Each finding keeps the request that decided it and the response that was stored, so any reviewer can replay the reasoning without taking your word for it.
          </p>
        </motion.div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════
   3. Verdict — animated GO/NO-GO toggle
   ═══════════════════════════════════════════════════════════ */

const BLOCKERS = [
  "Object authorization on /transactions/{id}",
  "Function authorization on /admin/users",
  "Rate limiting on /auth/login",
];

export function Verdict() {
  const [resolved, setResolved] = useState(false);

  return (
    <section
      id="release"
      className="relative border-t border-black/[0.07] bg-[#f8fafc] py-24 transition-colors duration-300 dark:border-white/[0.07] dark:bg-black lg:py-32"
      aria-label="Release gate"
    >
      <div className="mx-auto grid w-full max-w-[1360px] items-center gap-14 px-6 lg:grid-cols-2 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        >
          <p className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-[#64748b] dark:text-white/40">
            Release Gate
          </p>
          <h2 className="font-display text-[clamp(2.2rem,5vw,4.4rem)] font-medium leading-[1.02] tracking-[-0.035em] text-[#0f172a] dark:text-white">
            Fix. Verify. Decide.
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-[#475569] dark:text-white/60">
            Retesting separates what was resolved from what persists. Deterministic policy then turns verified evidence into a release decision the whole team can defend.
          </p>
          <button
            type="button"
            onClick={() => setResolved((r) => !r)}
            className="mt-8 inline-flex items-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-xs font-semibold text-[#0f172a] shadow-sm transition-all duration-300 hover:border-black/35 hover:bg-[#f1f5f9] dark:border-white/20 dark:bg-white/[0.04] dark:text-white dark:shadow-none dark:hover:border-white/45 dark:hover:bg-white/[0.08]"
          >
            <RefreshCw size={13} className={resolved ? "rotate-180" : ""} style={{ transition: "transform 0.5s" }} />
            {resolved ? "Reset Demo Blockers" : "Simulate Patch & Retest"}
          </button>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.7, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className={`rounded-2xl border-2 bg-white p-8 transition-all duration-700 dark:bg-[#070910] ${
            resolved
              ? "border-[#059669]/50 shadow-[0_24px_80px_-20px_rgba(5,150,105,0.2)] dark:border-[#2ee6a8]/55 dark:shadow-[0_0_80px_-20px_rgba(46,230,168,0.25)]"
              : "border-[#e11d48]/45 shadow-[0_24px_80px_-20px_rgba(225,29,72,0.15)] dark:border-[#ff5c7a]/45 dark:shadow-[0_0_80px_-20px_rgba(255,92,122,0.2)]"
          }`}
        >
          <p className="font-mono text-xs uppercase tracking-wider text-[#64748b] dark:text-white/50">
            Release decision · Build #4.18
          </p>
          <motion.div
            key={resolved ? "go" : "nogo"}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="mt-2 font-display text-6xl font-bold leading-none tracking-[-0.04em] sm:text-7xl"
          >
            <span className={resolved ? "text-[#059669] dark:text-[#2ee6a8]" : "text-[#e11d48] dark:text-[#ff5c7a]"}>
              {resolved ? "GO" : "NO-GO"}
            </span>
          </motion.div>

          <div className="mt-7 space-y-2.5">
            {BLOCKERS.map((b, i) => (
              <motion.div
                key={b}
                initial={false}
                animate={{ opacity: resolved ? 0.5 : 1 }}
                transition={{ duration: 0.4, delay: i * 0.07 }}
                className="flex items-center gap-3 rounded-xl border border-black/[0.07] bg-[#f8fafc] px-4 py-3 text-sm dark:border-white/10 dark:bg-white/[0.03]"
              >
                {resolved ? (
                  <CheckCircle2 size={18} className="shrink-0 text-[#059669] dark:text-[#2ee6a8]" />
                ) : (
                  <span className="h-4 w-4 shrink-0 rounded-full border border-[#e11d48]/70 dark:border-[#ff5c7a]/70" />
                )}
                <span className={resolved ? "line-through text-[#64748b] dark:text-white/50" : "text-[#0f172a] dark:text-white"}>
                  {b}
                </span>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════
   4. Architecture — staggered border-top cards
   ═══════════════════════════════════════════════════════════ */

const TRUST = [
  ["AI assists",       "Planning and explanation help, with provider keys held server-side."],
  ["Engine executes",  "Known deterministic templates run bounded, non-destructive tests."],
  ["Evidence verifies","Masked requests and responses prove each result."],
  ["Rules decide",     "Policy produces the final GO / NO-GO. AI never overrides it."],
] as const;

export function Architecture() {
  return (
    <section
      id="trust-model"
      className="relative border-t border-black/[0.07] bg-[#f8fafc] py-24 transition-colors duration-300 dark:border-white/[0.07] dark:bg-black lg:py-32"
    >
      <div className="mx-auto w-full max-w-[1360px] px-6 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.65 }}
          className="max-w-3xl"
        >
          <p className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-[#64748b] dark:text-white/40">
            Trust Model
          </p>
          <h2 className="font-display text-[clamp(2rem,4.4vw,3.8rem)] font-medium leading-[1.06] tracking-[-0.03em] text-[#0f172a] dark:text-white">
            AI assists. Evidence decides.
          </h2>
        </motion.div>

        <div className="mt-16 grid gap-8 lg:grid-cols-4">
          {TRUST.map(([title, text], i) => (
            <motion.div
              key={title}
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.6, delay: i * 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="group relative pt-6"
            >
              {/* Animated top border */}
              <div className="absolute inset-x-0 top-0 h-px bg-black/15 dark:bg-white/15">
                <motion.div
                  className="absolute left-0 top-0 h-full bg-[#0284c7] dark:bg-[#38d6ff]"
                  initial={{ width: "0%" }}
                  whileInView={{ width: "100%" }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.8, delay: 0.2 + i * 0.12, ease: "easeOut" }}
                />
              </div>

              <span className="font-mono text-xs text-[#0284c7] dark:text-[#31cdcf]">0{i + 1}</span>
              <h3 className="mt-3 font-display text-xl font-semibold text-[#0f172a] dark:text-white">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#475569] dark:text-white/60">{text}</p>
            </motion.div>
          ))}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.6, delay: 0.4 }}
          className="mt-14 flex items-center gap-3 rounded-xl border border-black/[0.07] bg-white px-5 py-4 text-sm text-[#475569] shadow-sm dark:border-white/10 dark:bg-[#070910] dark:text-white/60 dark:shadow-none"
        >
          <LockKeyhole size={16} className="shrink-0 text-[#0284c7] dark:text-[#31cdcf]" />
          <span>Keys stay server-side. Evidence is masked. Untested controls are never shown as passed.</span>
        </motion.div>
      </div>
    </section>
  );
}
