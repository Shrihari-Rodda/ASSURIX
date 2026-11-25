/**
 * Security overview (spec item 06) — the release status banner with blocking
 * reasons is fail-closed: an unknown or failed backend decision renders
 * PENDING / ERROR, never APPROVED. Posture scores are deliberately omitted;
 * the coverage row always shows its denominator.
 */
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Play, RefreshCcw, FileText, ShieldCheck, ChevronRight,
  ShieldAlert, AlertTriangle, AlertCircle, Info, CheckCircle2, Clock, ArrowUpRight,
  Check
} from "lucide-react";
import { api, QUERY_KEYS, isDemoMode } from "@/services";
import { PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Verdict, SeverityChip, StatusChip, SectionHeader, GateBadge } from "@/components/ui/display";
import { ErrorPanel, Skeleton, DemoTag } from "@/components/ui/feedback";
import { SeverityDonut, SeverityLegend, DecisionTrendChart } from "@/components/charts/charts";
import { AnimatedNumber } from "@/components/ui/animated-counter";
import { formatDateTime, formatDuration } from "@/utils/format";
import { SEVERITY_ORDER } from "@/types";
import { countSeverity, countTests } from "@/services/normalize";
import { useDecisions, useFindingsMap } from "@/hooks/use-scans";
import type { Scan, SeverityCounts, GateState } from "@/types";
import { cn } from "@/utils/cn";

const scrollSectionVariants = {
  hidden: { opacity: 0, y: 28 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: "spring" as const,
      stiffness: 280,
      damping: 26,
    },
  },
};

export default function OverviewPage() {
  const navigate = useNavigate();
  const demo = isDemoMode();

  const scansQuery = useQuery({ queryKey: QUERY_KEYS.scans, queryFn: () => api.listScans(), retry: 0 });
  const scans = (scansQuery.data ?? []) as Scan[];
  const completed = scans.filter((s) => s.status === "completed");
  const latest = completed[0];

  const decisionQuery = useQuery({
    queryKey: QUERY_KEYS.decision(latest?.id ?? "none"),
    queryFn: () => api.getDecision(latest!.id),
    enabled: !!latest,
    retry: 0,
  });
  const coverageQuery = useQuery({
    queryKey: QUERY_KEYS.coverage(latest?.id ?? "none"),
    queryFn: () => api.getCoverage(latest!.id),
    enabled: !!latest,
    retry: 0,
  });
  const findingsQuery = useQuery({
    queryKey: QUERY_KEYS.findings(latest?.id ?? "none"),
    queryFn: () => api.listFindings(latest!.id),
    enabled: !!latest,
    retry: 0,
  });

  const findings = findingsQuery.data ?? [];
  const failedFindings = findings.filter((f) => f.status === "failed");
  const counts: SeverityCounts = countSeverity(findings);
  const testCounts = countTests(findings);
  const totalFindings = counts.critical + counts.high + counts.medium + counts.low + counts.info;
  const affected = [...new Set(failedFindings.map((f) => f.endpoint))];

  // Fail-closed decision display.
  let gateState: GateState = "pending";
  if (decisionQuery.data) gateState = decisionQuery.data.result;
  else if (decisionQuery.isError) gateState = "error";

  const retestPair = completed.length >= 2 ? { baseline: completed[1], candidate: completed[0] } : null;

  const recentCompletedIds = completed.slice(0, 8).map((s) => s.id);
  const { loaded: decisions } = useDecisions(recentCompletedIds);
  const findingsByScan = useFindingsMap(recentCompletedIds);

  const executedControls = coverageQuery.data?.executedCount ?? 0;
  const totalControls = coverageQuery.data?.totalControls ?? 20;
  const coveragePercent = Math.round((executedControls / (totalControls || 1)) * 100);

  return (
    <div className="mx-auto w-full max-w-7xl px-6 md:px-8 py-6 space-y-6">
      <PageHeader
        index="06 / Overview"
        title="Release assurance overview"
        description="Latest scan, authoritative decision and honest coverage for the selected project."
        tag={demo ? <DemoTag /> : <span className="font-mono text-2xs text-ink-muted">live backend</span>}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="primary" magnetic onClick={() => navigate("/app/scans/new")}>
              <Play size={13} aria-hidden /> New scan
            </Button>
            <Button variant="secondary" onClick={() => navigate(`/app/retest${latest ? `?baseline=${latest.id}` : ""}`)} disabled={!latest}>
              <RefreshCcw size={13} aria-hidden /> Retest
            </Button>
            <Button variant="secondary" onClick={() => navigate("/app/reports")} disabled={!latest}>
              <FileText size={13} aria-hidden /> Report
            </Button>
          </div>
        }
      />

      {/* Release gate banner — floating frosted glass card with scroll reveal */}
      <motion.section
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.15 }}
        variants={scrollSectionVariants}
        className="glass-card relative overflow-hidden rounded-2xl border-t-4 border-t-blue-500 bg-gradient-to-b from-blue-50/50 via-white/85 to-white/95 dark:from-blue-950/20 dark:to-surface-1 border border-blue-200/80 dark:border-blue-900/30 shadow-[0_12px_36px_-6px_rgba(59,130,246,0.15),inset_0_1px_0_rgba(255,255,255,0.95)]"
        aria-label="Latest release decision"
      >
        {/* Top metadata pill bar */}
        <div className="flex items-center justify-between border-b border-hairline/60 px-7 py-2.5 bg-slate-50/60 dark:bg-white/[0.02]">
          <div className="flex items-center gap-2 text-2xs font-mono text-ink-muted">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>REAL-TIME RELEASE ASSURANCE POLICY ENGINE</span>
          </div>
          <span className="inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-950/40 px-3 py-0.5 font-mono text-[10px] font-bold text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/40 shadow-2xs">
            Authoritative Gate
          </span>
        </div>

        <div className="grid gap-0 lg:grid-cols-12">
          {/* Verdict Column */}
          <div className="border-b border-hairline lg:border-b-0 lg:border-r flex min-w-0 flex-col justify-center gap-3 overflow-hidden p-7 lg:col-span-5">
            {scansQuery.isLoading ? (
              <Skeleton className="h-16 w-64" />
            ) : !latest ? (
              <p className="text-sm text-ink-muted">
                No completed scan yet. Run your first authorised scan to produce a release decision.
              </p>
            ) : decisionQuery.data ? (
              <>
                <div className="micro-label flex items-center gap-3">
                  <span>Release {latest.releaseVersion ?? "unlabelled"} · scan {latest.id}</span>
                  {latest.linkedScanId && <span className="text-accent font-semibold">retest</span>}
                </div>
                <Verdict state={gateState} />
                <p className="max-w-md text-xs leading-relaxed text-ink-muted">
                  {decisionQuery.data.reasons[0]}
                </p>
                <div className="pt-1">
                  <Link to={`/app/release-gate?scan=${latest.id}`} className="inline-flex items-center gap-1 text-2xs font-semibold text-accent hover:underline">
                    Full decision trail <ChevronRight size={11} aria-hidden />
                  </Link>
                </div>
              </>
            ) : decisionQuery.isError ? (
              <ErrorPanel error={decisionQuery.error} retry={() => decisionQuery.refetch()} context="release decision" />
            ) : (
              <>
                <div className="micro-label">Release {latest.releaseVersion ?? "unlabelled"} · scan {latest.id}</div>
                <Verdict state="pending" size="section" />
                <p className="text-xs text-ink-muted">
                  {decisionQuery.isFetching ? "Awaiting authoritative backend decision…" : "No decision recorded."}
                </p>
              </>
            )}
          </div>

          {/* Blocking reasons column */}
          <div className="border-b border-hairline lg:border-b-0 lg:border-r p-7 lg:col-span-4 flex flex-col justify-center">
            <h3 className="micro-label mb-3 font-semibold">Blocking reasons</h3>
            {decisionQuery.data ? (
              decisionQuery.data.triggeredRules.length > 0 ? (
                <div className="space-y-2.5">
                  {decisionQuery.data.triggeredRules.slice(0, 2).map((rule) => (
                    <div key={rule.id} className="rounded-xl border-l-3 border-critical bg-critical/5 p-3 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-2xs font-bold text-critical">{rule.id}</span>
                        <span className="font-mono text-[10px] text-ink-muted">{rule.findingIds.length} findings</span>
                      </div>
                      <p className="text-2xs leading-relaxed text-ink mt-0.5 line-clamp-1">{rule.description}</p>
                    </div>
                  ))}
                  {decisionQuery.data.triggeredRules.length > 2 && (
                    <Link to={`/app/release-gate?scan=${latest?.id}`} className="text-[11px] font-semibold text-critical hover:underline inline-block pt-1">
                      +{decisionQuery.data.triggeredRules.length - 2} more blocking rules in trail →
                    </Link>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3.5 text-xs text-emerald-800 dark:bg-emerald-950/20 dark:text-emerald-300">
                  <Check size={16} className="text-emerald-600 shrink-0" />
                  <span>Zero blocking rules triggered. Candidate satisfies all release gates.</span>
                </div>
              )
            ) : (
              <p className="text-2xs text-ink-muted">— awaiting backend verdict.</p>
            )}
          </div>

          {/* Coverage denominator column */}
          <div className="p-7 lg:col-span-3 flex flex-col justify-center">
            <h3 className="micro-label mb-2 font-semibold">OWASP coverage</h3>
            {coverageQuery.data ? (
              <div className="space-y-3">
                <div className="flex items-baseline gap-2">
                  <p className="font-display text-4xl font-bold text-ink tnum">
                    <AnimatedNumber value={coverageQuery.data.executedCount} />
                  </p>
                  <span className="text-base text-ink-muted font-display font-medium">/ {coverageQuery.data.totalControls}</span>
                  <span className="ml-auto font-mono text-xs font-semibold text-accent">{coveragePercent}%</span>
                </div>

                {/* Smooth Progress Bar */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-surface-3">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${coveragePercent}%` }}
                    transition={{ duration: 1, ease: "easeOut" }}
                    className="h-full rounded-full bg-accent"
                  />
                </div>

                <Link to={`/app/owasp/web`} className="inline-flex items-center gap-1 text-2xs font-semibold text-accent hover:underline pt-1">
                  Explore coverage matrices <ChevronRight size={11} aria-hidden />
                </Link>
              </div>
            ) : coverageQuery.isLoading ? (
              <Skeleton className="h-16 w-36" />
            ) : (
              <ErrorPanel error={coverageQuery.error} retry={() => coverageQuery.refetch()} context="coverage" />
            )}
          </div>
        </div>
      </motion.section>

      {/* KPI strip — highlighted frosted glass cards with animated counters */}
      <motion.section
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.15 }}
        variants={scrollSectionVariants}
        className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6"
        aria-label="Key metrics"
      >
        {SEVERITY_ORDER.slice(0, 4).map((s, idx) => {
          const count = counts[s.toLowerCase() as keyof SeverityCounts];
          const config = (
            {
              Critical: {
                card: "border-t-4 border-t-rose-500 bg-gradient-to-b from-rose-50/70 via-white/85 to-white/95 dark:from-rose-950/25 dark:to-surface-1 border border-rose-200/80 dark:border-rose-900/40 text-critical shadow-[0_8px_25px_-4px_rgba(244,63,94,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] hover:border-rose-300 hover:shadow-[0_12px_32px_-4px_rgba(244,63,94,0.22)]",
                badge: "bg-rose-100/90 border border-rose-300/80 text-rose-600 shadow-xs",
                icon: ShieldAlert,
                desc: "Release blocker",
              },
              High: {
                card: "border-t-4 border-t-orange-500 bg-gradient-to-b from-orange-50/70 via-white/85 to-white/95 dark:from-orange-950/25 dark:to-surface-1 border border-orange-200/80 dark:border-orange-900/40 text-high shadow-[0_8px_25px_-4px_rgba(249,115,22,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] hover:border-orange-300 hover:shadow-[0_12px_32px_-4px_rgba(249,115,22,0.22)]",
                badge: "bg-orange-100/90 border border-orange-300/80 text-orange-600 shadow-xs",
                icon: AlertTriangle,
                desc: "Prod blocker",
              },
              Medium: {
                card: "border-t-4 border-t-amber-400 bg-gradient-to-b from-amber-50/70 via-white/85 to-white/95 dark:from-amber-950/25 dark:to-surface-1 border border-amber-200/80 dark:border-amber-900/40 text-medium shadow-[0_8px_25px_-4px_rgba(245,158,11,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] hover:border-amber-300 hover:shadow-[0_12px_32px_-4px_rgba(245,158,11,0.22)]",
                badge: "bg-amber-100/90 border border-amber-300/80 text-amber-600 shadow-xs",
                icon: AlertCircle,
                desc: "Max 3 allowed",
              },
              Low: {
                card: "border-t-4 border-t-sky-400 bg-gradient-to-b from-sky-50/70 via-white/85 to-white/95 dark:from-sky-950/25 dark:to-surface-1 border border-sky-200/80 dark:border-sky-900/40 text-low shadow-[0_8px_25px_-4px_rgba(56,189,248,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] hover:border-sky-300 hover:shadow-[0_12px_32px_-4px_rgba(56,189,248,0.22)]",
                badge: "bg-sky-100/90 border border-sky-300/80 text-sky-600 shadow-xs",
                icon: Info,
                desc: "Hardening triage",
              },
            } as Record<string, { card: string; badge: string; icon: typeof ShieldAlert; desc: string }>
          )[s];
          if (!config) return null;
          const Icon = config.icon;

          return (
            <motion.div
              key={s}
              initial={{ opacity: 0, y: 18, scale: 0.95 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ type: "spring" as const, stiffness: 380, damping: 24, delay: idx * 0.05 }}
              whileHover={{ y: -4, scale: 1.01 }}
              className={cn("glass-card rounded-2xl flex flex-col justify-between p-5 cursor-pointer backdrop-blur-xl", config.card)}
              onClick={() => navigate(`/app/findings?severity=${s}`)}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="micro-label font-bold text-ink-muted">{s}</span>
                <span className={cn("flex h-7 w-7 items-center justify-center rounded-full border shadow-2xs", config.badge)}>
                  <Icon size={14} aria-hidden />
                </span>
              </div>
              <div className="my-2">
                <span className="font-display text-3xl font-bold tnum leading-none">
                  <AnimatedNumber value={count} />
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span>{config.desc}</span>
                <ArrowUpRight size={12} className="opacity-60" aria-hidden />
              </div>
            </motion.div>
          );
        })}

        {/* Tests Executed Box */}
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.95 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ type: "spring" as const, stiffness: 380, damping: 24, delay: 0.22 }}
          whileHover={{ y: -4, scale: 1.01 }}
          className="glass-card rounded-2xl flex flex-col justify-between p-5 border-t-4 border-t-purple-500 bg-gradient-to-b from-purple-50/70 via-white/85 to-white/95 dark:from-purple-950/25 dark:to-surface-1 border border-purple-200/80 dark:border-purple-900/40 shadow-[0_8px_25px_-4px_rgba(168,85,247,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] hover:border-purple-300 hover:shadow-[0_12px_32px_-4px_rgba(168,85,247,0.22)] cursor-pointer backdrop-blur-xl"
          onClick={() => navigate("/app/inventory")}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="micro-label font-bold text-ink-muted">Tests Executed</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full border bg-purple-100/90 border-purple-300/80 text-purple-600 shadow-xs">
              <CheckCircle2 size={14} aria-hidden />
            </span>
          </div>
          <div className="my-2">
            <span className="font-display text-3xl font-bold tnum leading-none text-ink">
              <AnimatedNumber value={latest ? testCounts.executed : 0} />
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span className="truncate">{latest ? `${testCounts.passed} pass · ${testCounts.failed} fail` : "no scan"}</span>
            <ArrowUpRight size={12} className="opacity-60" aria-hidden />
          </div>
        </motion.div>

        {/* Scan Duration Box */}
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.95 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ type: "spring" as const, stiffness: 380, damping: 24, delay: 0.28 }}
          whileHover={{ y: -4, scale: 1.01 }}
          className="glass-card rounded-2xl flex flex-col justify-between p-5 border-t-4 border-t-emerald-400 bg-gradient-to-b from-emerald-50/70 via-white/85 to-white/95 dark:from-emerald-950/25 dark:to-surface-1 border border-emerald-200/80 dark:border-emerald-900/40 shadow-[0_8px_25px_-4px_rgba(16,185,129,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] hover:border-emerald-300 hover:shadow-[0_12px_32px_-4px_rgba(16,185,129,0.22)] cursor-pointer backdrop-blur-xl"
          onClick={() => navigate("/app/scans")}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="micro-label font-bold text-ink-muted">Scan Duration</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full border bg-emerald-100/90 border-emerald-300/80 text-emerald-600 shadow-xs">
              <Clock size={14} aria-hidden />
            </span>
          </div>
          <div className="my-2">
            <span className="font-display text-3xl font-bold tnum leading-none text-ink">
              {latest ? formatDuration(latest.durationMs) : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span className="truncate">{latest ? formatDateTime(latest.completedAt) : "standby"}</span>
            <ArrowUpRight size={12} className="opacity-60" aria-hidden />
          </div>
        </motion.div>
      </motion.section>

      {/* Charts Section */}
      <motion.div
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.15 }}
        variants={scrollSectionVariants}
        className="grid gap-6 lg:grid-cols-12"
      >
        {/* Findings distribution */}
        <Card className="p-6 lg:col-span-5 border-t-4 border-t-purple-500 bg-gradient-to-b from-purple-50/40 via-white/85 to-white/95 dark:from-purple-950/25 dark:to-surface-1 border border-purple-200/80 dark:border-purple-900/30 shadow-[0_10px_30px_-5px_rgba(168,85,247,0.14),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl" interactive={false}>
          <SectionHeader index="06.1" title="Findings by severity" />
          <SeverityDonut counts={counts} total={totalFindings} />
          <div className="mt-2">
            <SeverityLegend counts={counts} />
          </div>
        </Card>

        {/* Decision trend */}
        <Card className="p-6 lg:col-span-7 border-t-4 border-t-blue-500 bg-gradient-to-b from-blue-50/40 via-white/85 to-white/95 dark:from-blue-950/25 dark:to-surface-1 border border-blue-200/80 dark:border-blue-900/30 shadow-[0_10px_30px_-5px_rgba(59,130,246,0.14),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl" interactive={false}>
          <SectionHeader index="06.2" title="Decision trend" hint="blocking findings per scan" />
          {scansQuery.isLoading ? (
            <Skeleton className="h-44" />
          ) : completed.length === 0 ? (
            <p className="py-8 text-2xs text-ink-muted">No completed scans yet.</p>
          ) : (
            <DecisionTrendChart
              scans={completed.slice(0, 8).map((s) => {
                const d = decisions[s.id];
                const scanFindings = findingsByScan[s.id];
                const scanCounts = scanFindings ? countSeverity(scanFindings) : counts;
                return {
                  id: s.id,
                  label: `${s.id} · ${s.releaseVersion ?? ""}`,
                  result: d ? d.result : "pending",
                  counts: scanCounts,
                };
              })}
            />
          )}
        </Card>
      </motion.div>

      {/* Streamlined Findings & Components */}
      <motion.div
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.15 }}
        variants={scrollSectionVariants}
        className="grid gap-6 lg:grid-cols-12"
      >
        {/* Recent findings */}
        <Card className="p-6 lg:col-span-7 border-t-4 border-t-rose-500 bg-gradient-to-b from-rose-50/40 via-white/85 to-white/95 dark:from-rose-950/25 dark:to-surface-1 border border-rose-200/80 dark:border-rose-900/30 shadow-[0_10px_30px_-5px_rgba(244,63,94,0.14),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl" interactive={false}>
          <SectionHeader
            index="06.3"
            title="Recent findings"
            actions={
              <Link to="/app/findings" className="text-2xs font-semibold text-accent hover:underline">
                View all in Vulnerability centre →
              </Link>
            }
          />
          {findingsQuery.isLoading ? (
            <div className="flex flex-col gap-2 pt-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : failedFindings.length === 0 ? (
            <p className="py-6 text-2xs text-ink-muted">No failed findings in the latest scan.</p>
          ) : (
            <ul className="flex flex-col gap-2 pt-2">
              {failedFindings.slice(0, 4).map((f, idx) => (
                <motion.li
                  key={f.id}
                  initial={{ opacity: 0, x: -14 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ type: "spring" as const, stiffness: 350, damping: 26, delay: idx * 0.05 }}
                >
                  <Link
                    to={`/app/findings?finding=${f.id}`}
                    className="glass-box flex items-center gap-3 px-4 py-3 transition-all hover:translate-x-1"
                  >
                    <span className="font-mono text-2xs text-ink-muted">{f.id}</span>
                    <SeverityChip severity={f.severity} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-xs text-ink font-medium">{f.title}</span>
                    <span className="hidden font-mono text-2xs text-ink-muted xl:inline truncate max-w-xs">{f.endpoint}</span>
                  </Link>
                </motion.li>
              ))}
            </ul>
          )}
        </Card>

        {/* Affected components */}
        <Card className="p-6 lg:col-span-5 border-t-4 border-t-teal-500 bg-gradient-to-b from-teal-50/40 via-white/85 to-white/95 dark:from-teal-950/25 dark:to-surface-1 border border-teal-200/80 dark:border-teal-900/30 shadow-[0_10px_30px_-5px_rgba(20,184,166,0.14),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl" interactive={false}>
          <SectionHeader
            index="06.4"
            title="Affected components"
            actions={
              <Link to="/app/inventory" className="text-2xs font-semibold text-accent hover:underline">
                API Inventory →
              </Link>
            }
          />
          {affected.length === 0 ? (
            <p className="py-4 text-2xs text-ink-muted">None — no failed findings.</p>
          ) : (
            <ul className="flex flex-col gap-2 pt-2">
              {affected.slice(0, 4).map((endpoint, idx) => (
                <motion.li
                  key={endpoint}
                  initial={{ opacity: 0, x: 14 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ type: "spring" as const, stiffness: 350, damping: 26, delay: idx * 0.05 }}
                  className="glass-box font-mono text-2xs text-ink px-3.5 py-2.5 truncate"
                >
                  {endpoint}
                </motion.li>
              ))}
              {affected.length > 4 && (
                <li className="text-2xs text-ink-muted pt-1">
                  +{affected.length - 4} more endpoints in API Inventory
                </li>
              )}
            </ul>
          )}
          <div className="mt-5 border-t border-hairline pt-4">
            <h3 className="micro-label mb-2 font-semibold">Verified fixes</h3>
            {retestPair ? (
              <Link to={`/app/retest?baseline=${retestPair.baseline.id}&candidate=${retestPair.candidate.id}`} className="inline-flex items-center gap-1.5 text-2xs font-semibold text-accent hover:underline">
                <ShieldCheck size={13} aria-hidden /> Compare {retestPair.baseline.id} → {retestPair.candidate.id} <ChevronRight size={11} aria-hidden />
              </Link>
            ) : (
              <p className="text-2xs text-ink-muted">A retest pair is required to count verified fixes.</p>
            )}
          </div>
        </Card>
      </motion.div>

      {/* Recent scans strip */}
      <motion.section
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.15 }}
        variants={scrollSectionVariants}
        className="space-y-4"
        aria-label="Recent scans"
      >
        <SectionHeader
          index="06.5"
          title="Recent scans"
          actions={
            <Link to="/app/scans" className="text-2xs font-semibold text-accent hover:underline">
              Scan history →
            </Link>
          }
        />
        {scansQuery.isLoading ? (
          <Skeleton className="h-20" />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {scans.slice(0, 3).map((s, idx) => {
              const d = decisions[s.id];
              const scanThemes = [
                "border-t-4 border-t-blue-500 bg-gradient-to-b from-blue-50/50 via-white/85 to-white/95 border-blue-200/80 shadow-[0_10px_28px_-4px_rgba(59,130,246,0.15),inset_0_1px_0_rgba(255,255,255,0.95)] hover:border-blue-300",
                "border-t-4 border-t-purple-500 bg-gradient-to-b from-purple-50/50 via-white/85 to-white/95 border-purple-200/80 shadow-[0_10px_28px_-4px_rgba(168,85,247,0.15),inset_0_1px_0_rgba(255,255,255,0.95)] hover:border-purple-300",
                "border-t-4 border-t-emerald-500 bg-gradient-to-b from-emerald-50/50 via-white/85 to-white/95 border-emerald-200/80 shadow-[0_10px_28px_-4px_rgba(16,185,129,0.15),inset_0_1px_0_rgba(255,255,255,0.95)] hover:border-emerald-300",
              ];
              const cardTheme = scanThemes[idx % scanThemes.length];

              return (
                <motion.li
                  key={s.id}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ type: "spring" as const, stiffness: 380, damping: 25, delay: idx * 0.07 }}
                  whileHover={{ y: -3 }}
                >
                  <Link
                    to={s.status === "completed" ? `/app/release-gate?scan=${s.id}` : `/app/scans/${s.id}`}
                    className={cn("glass-card rounded-2xl block p-5 transition-all hover:shadow-lg backdrop-blur-xl", cardTheme)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-2xs font-bold text-accent">{s.id}</span>
                      {d ? <GateBadge state={d.result} /> : <StatusChip status={s.status === "completed" ? "passed" : "not_tested"} size="sm" />}
                    </div>
                    <p className="mt-2 text-xs font-semibold text-ink">
                      {s.releaseVersion ?? "unlabelled"} · {s.profile} profile
                    </p>
                    <p className="font-mono text-[10px] text-ink-muted tnum">{formatDateTime(s.createdAt)}</p>
                  </Link>
                </motion.li>
              );
            })}
          </ul>
        )}
      </motion.section>

      {scansQuery.isError ? <ErrorPanel error={scansQuery.error} retry={() => scansQuery.refetch()} context="scan list" /> : null}
    </div>
  );
}

