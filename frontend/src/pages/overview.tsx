/**
 * Reconstructed security posture overview. Fail-closed release state:
 * unknown or failed backend decisions render PENDING / ERROR, never APPROVED.
 */
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  FileText,
  Play,
  RefreshCcw,
  ShieldAlert,
} from "lucide-react";
import { api, QUERY_KEYS, isDemoMode } from "@/services";
import { PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { GateBadge, SectionHeader, SeverityChip, StatusChip, Verdict } from "@/components/ui/display";
import { DemoTag, ErrorPanel, Skeleton } from "@/components/ui/feedback";
import { DecisionTrendChart, SeverityDonut, SeverityLegend } from "@/components/charts/charts";
import { AnimatedNumber } from "@/components/ui/animated-counter";
import { formatDateTime, formatDuration } from "@/utils/format";
import { countSeverity, countTests } from "@/services/normalize";
import { useDecisions, useFindingsMap } from "@/hooks/use-scans";
import type { GateState, Scan } from "@/types";

function Panel({ title, hint, action, children, className = "" }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`ax-panel ax-card ${className}`}>
      <header className="ax-card-head">
        <div>
          <h2 className="ax-card-title">{title}</h2>
          {hint ? <p className="ax-card-hint">{hint}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Coverage gauge: gradient arc that fills to the executed-control percentage. */
function CoverageRing({ percent, executed }: { percent: number; executed: number }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, percent));
  return (
    <div className="ax-ring-wrap">
      <svg viewBox="0 0 128 128" className="ax-ring" role="img" aria-label={`${clamped}% of controls executed`}>
        <defs>
          <linearGradient id="ax-ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7c5cff" />
            <stop offset="0.6" stopColor="#38d6ff" />
            <stop offset="1" stopColor="#2ee6a8" />
          </linearGradient>
        </defs>
        <circle cx="64" cy="64" r={radius} className="ax-ring-track" />
        <motion.circle
          cx="64"
          cy="64"
          r={radius}
          className="ax-ring-bar"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - clamped / 100) }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="ax-ring-center">
        <strong><AnimatedNumber value={clamped} />%</strong>
        <span>{executed} executed</span>
      </div>
    </div>
  );
}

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
  const counts = countSeverity(findings);
  const testCounts = countTests(findings);
  const totalFindings = counts.critical + counts.high + counts.medium + counts.low + counts.info;
  const affected = [...new Set(failedFindings.map((f) => f.endpoint))];
  const executedControls = coverageQuery.data?.executedCount ?? 0;
  const totalControls = coverageQuery.data?.totalControls ?? 20;
  const coveragePercent = Math.round((executedControls / (totalControls || 1)) * 100);
  const retestPair = completed.length >= 2 ? { baseline: completed[1], candidate: completed[0] } : null;
  const recentCompletedIds = completed.slice(0, 8).map((s) => s.id);
  const { loaded: decisions } = useDecisions(recentCompletedIds);
  const findingsByScan = useFindingsMap(recentCompletedIds);

  let gateState: GateState = "pending";
  if (decisionQuery.data) gateState = decisionQuery.data.result;
  else if (decisionQuery.isError) gateState = "error";

  return (
    <div className="flex flex-col">
      <PageHeader
        index="Overview"
        title="Security posture"
        description="Latest assessment, release readiness, attack surface, and verification progress for the active workspace."
        tag={demo ? <DemoTag /> : <span className="font-mono text-2xs text-ink-muted">live backend</span>}
        actions={
          <>
            <Button variant="primary" magnetic onClick={() => navigate("/app/scans/new")}><Play size={13} aria-hidden /> New scan</Button>
            <Button variant="secondary" onClick={() => navigate(`/app/retest${latest ? `?baseline=${latest.id}` : ""}`)} disabled={!latest}><RefreshCcw size={13} aria-hidden /> Retest</Button>
            <Button variant="secondary" onClick={() => navigate("/app/reports")} disabled={!latest}><FileText size={13} aria-hidden /> Report</Button>
          </>
        }
      />

      <div className="ax-bento">
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="ax-hero ax-span-7"
          data-state={latest && decisionQuery.data ? gateState : decisionQuery.isError ? "error" : "pending"}
        >
          <div className="ax-hero-glow" aria-hidden />
          <div className="ax-hero-body">
            <p className="ax-kicker">Release readiness</p>
            {scansQuery.isLoading ? <Skeleton className="mt-6 h-16 w-72" /> : !latest ? (
              <p className="ax-hero-reason">No completed scan yet. Run an authorised assessment to produce a deterministic release decision.</p>
            ) : decisionQuery.data ? (
              <>
                <p className="ax-hero-meta">Release {latest.releaseVersion ?? "unlabelled"} · scan {latest.id}</p>
                <div className="mt-4"><Verdict state={gateState} /></div>
                <p className="ax-hero-reason">{decisionQuery.data.reasons[0]}</p>
                <Link to={`/app/release-gate?scan=${latest.id}`} className="ax-text-link mt-5">Full decision trail <ChevronRight size={14} aria-hidden /></Link>
              </>
            ) : decisionQuery.isError ? (
              <div className="mt-5"><ErrorPanel error={decisionQuery.error} retry={() => decisionQuery.refetch()} context="release decision" /></div>
            ) : (
              <div className="mt-5"><Verdict state="pending" size="section" /><p className="ax-hero-reason">Awaiting authoritative backend decision…</p></div>
            )}
          </div>
          <dl className="ax-hero-stats">
            <div><dt>Critical + High</dt><dd className="text-critical"><AnimatedNumber value={counts.critical + counts.high} /></dd></div>
            <div><dt>Failed checks</dt><dd><AnimatedNumber value={testCounts.failed} /><small>{testCounts.passed} passed</small></dd></div>
            <div><dt>Duration</dt><dd>{latest ? formatDuration(latest.durationMs) : "—"}</dd></div>
          </dl>
        </motion.section>

        <Panel title="OWASP coverage" hint="Executed controls across Web 2025 and API 2023" className="ax-span-5 ax-fill" action={<Link to="/app/owasp/web" className="ax-link">Matrices <ArrowUpRight size={12} aria-hidden /></Link>}>
          {coverageQuery.data ? (
            <div className="ax-cov">
              <CoverageRing percent={coveragePercent} executed={executedControls} />
              <div className="ax-cov-copy">
                <p className="ax-cov-big"><AnimatedNumber value={executedControls} /> <small>/ {totalControls} controls</small></p>
                <p className="ax-cov-note">Executed controls only. Not-tested and manual-review controls remain visible in the OWASP matrices.</p>
              </div>
            </div>
          ) : coverageQuery.isLoading ? <Skeleton className="h-40 !rounded-2xl" /> : <ErrorPanel error={coverageQuery.error} retry={() => coverageQuery.refetch()} context="coverage" />}
        </Panel>

        <Panel title="Risk distribution" hint="Findings by severity" className="ax-span-4">
          <SeverityDonut counts={counts} total={totalFindings} />
          <div className="mt-3"><SeverityLegend counts={counts} /></div>
        </Panel>
        <Panel title="Assessment activity" hint="Release decision per recent scan" className="ax-span-5">
          {scansQuery.isLoading ? <Skeleton className="h-44 !rounded-2xl" /> : completed.length === 0 ? <p className="py-8 text-2xs text-ink-muted">No completed scans yet.</p> : (
            <DecisionTrendChart scans={completed.slice(0, 8).map((s) => ({ id: s.id, label: `${s.id} · ${s.releaseVersion ?? ""}`, result: decisions[s.id]?.result ?? "pending", counts: findingsByScan[s.id] ? countSeverity(findingsByScan[s.id]) : counts }))} />
          )}
        </Panel>
        <Panel title="Attack surface" hint="Affected endpoints in the latest scan" className="ax-span-3">
          <p className="ax-big-number">{affected.length}</p>
          <div className="mt-5 flex flex-col gap-2">{affected.slice(0, 4).map((endpoint) => <span key={endpoint} className="ax-pill-endpoint">{endpoint}</span>)}</div>
          <Link to="/app/inventory" className="ax-text-link mt-5">API inventory <ArrowUpRight size={13} aria-hidden /></Link>
        </Panel>

        <Panel title="Critical findings" hint="Failed checks that block release" className="ax-span-7" action={<Link to="/app/findings" className="ax-link">All findings <ArrowUpRight size={12} aria-hidden /></Link>}>
          {findingsQuery.isLoading ? <div className="space-y-2"><Skeleton className="h-10 !rounded-xl" /><Skeleton className="h-10 !rounded-xl" /></div> : failedFindings.length === 0 ? (
            <p className="flex items-center gap-2 py-5 text-sm text-success"><CheckCircle2 size={16} aria-hidden /> No failed findings in the latest scan.</p>
          ) : (
            <ul className="ax-list">{failedFindings.slice(0, 5).map((f) => (
              <li key={f.id}>
                <Link to={`/app/findings?finding=${f.id}`} className="ax-row">
                  <span className="ax-row-id">{f.id}</span>
                  <SeverityChip severity={f.severity} size="sm" />
                  <span className="ax-row-title">{f.title}</span>
                  <span className="ax-row-sub">{f.endpoint}</span>
                  <ChevronRight size={14} className="shrink-0 text-ink-muted" aria-hidden />
                </Link>
              </li>
            ))}</ul>
          )}
        </Panel>
        <Panel title="Retest progress" hint="Verify fixed, persistent and new findings" className="ax-span-5">
          {retestPair ? (
            <div>
              <p className="text-sm leading-relaxed text-ink-muted">Compare baseline <span className="text-ink">{retestPair.baseline.id}</span> with candidate <span className="text-ink">{retestPair.candidate.id}</span> to verify fixed, persistent, and new findings.</p>
              <Link to={`/app/retest?baseline=${retestPair.baseline.id}&candidate=${retestPair.candidate.id}`} className="btn-glow mt-5 inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13px] font-semibold text-white">Open comparison <ChevronRight size={13} aria-hidden /></Link>
            </div>
          ) : <p className="text-sm leading-relaxed text-ink-muted">A retest pair is required before verified fixes can be counted.</p>}
          <div className="mt-6 border-t border-hairline pt-5">
            <p className="ax-kicker">Blocking reasons</p>
            {decisionQuery.data?.triggeredRules.length ? <ul className="mt-3 space-y-2.5">{decisionQuery.data.triggeredRules.slice(0, 3).map((rule) => <li key={rule.id} className="flex gap-2 text-[13px] leading-relaxed text-ink-muted"><ShieldAlert size={14} className="mt-0.5 shrink-0 text-critical" aria-hidden /><span><span className="font-mono text-critical">{rule.id}</span> · {rule.description}</span></li>)}</ul> : <p className="mt-3 text-[13px] text-ink-muted">No blocking rules are currently reported.</p>}
          </div>
        </Panel>
      </div>

      <section className="mx-8 mt-10" aria-label="Recent scans">
        <SectionHeader index="Recent" title="Assessment timeline" actions={<Link to="/app/scans" className="ax-link">Scan history <ArrowUpRight size={12} aria-hidden /></Link>} />
        {scansQuery.isLoading ? <Skeleton className="h-24 !rounded-2xl" /> : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{scans.slice(0, 3).map((s) => {
            const d = decisions[s.id];
            return (
              <Link key={s.id} to={s.status === "completed" ? `/app/release-gate?scan=${s.id}` : `/app/scans/${s.id}`} className="ax-panel ax-scan">
                <div className="flex items-center justify-between gap-2"><span className="font-mono text-xs font-bold text-accent">{s.id}</span>{d ? <GateBadge state={d.result} /> : <StatusChip status={s.status === "completed" ? "passed" : "not_tested"} size="sm" />}</div>
                <p className="mt-4 text-[15px] font-semibold">{s.releaseVersion ?? "unlabelled"} · {s.profile} profile</p>
                <p className="mt-1 font-mono text-[11px] text-ink-muted">{formatDateTime(s.createdAt)}</p>
              </Link>
            );
          })}</div>
        )}
      </section>
      {scansQuery.isError ? <div className="mx-8 mt-6"><ErrorPanel error={scansQuery.error} retry={() => scansQuery.refetch()} context="scan list" /></div> : null}
    </div>
  );
}
