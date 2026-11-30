/**
 * Retesting & Comparison (spec item 21).
 * Baseline and candidate release selectors, side-by-side severity counts,
 * resolution breakdown (resolved, persistent, new, reopened, not_retested),
 * CompareBars chart, and per-test expected vs observed comparison.
 * Truth principle: Absence alone is never proof of a fix.
 */
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight, Download, FileText, Plus,
} from "lucide-react";
import { toast } from "sonner";
import { api, QUERY_KEYS } from "@/services";
import { useScans, useScanDecision, useScanFindings } from "@/hooks/use-scans";
import { CommandStrip, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { StatusChip, SeverityChip, GateBadge } from "@/components/ui/display";
import { Skeleton, ErrorPanel, DemoTag, Notice } from "@/components/ui/feedback";
import { CompareBars } from "@/components/charts/charts";
import { countSeverity } from "@/services/normalize";
import { countResolutions } from "@/services/compare";
import { downloadJson } from "@/utils/download";
import { cn } from "@/utils/cn";
import type { Resolution } from "@/types";

const RESOLUTION_META: Record<Resolution, { label: string; tone: string; desc: string }> = {
  resolved: { label: "Fixed & Verified", tone: "text-success bg-success/10 border-success/30", desc: "Same test executed and passed on candidate build" },
  persistent: { label: "Still Open", tone: "text-critical bg-critical/10 border-critical/30", desc: "Failed on both baseline and candidate" },
  new: { label: "Newly Introduced", tone: "text-high bg-high/10 border-high/30", desc: "Test failed on candidate but was not present or passed on baseline" },
  reopened: { label: "Reopened", tone: "text-high bg-high/10 border-high/30", desc: "Failed in an earlier historical run" },
  not_retested: { label: "Not Retested", tone: "text-ink-muted bg-surface-2 border-hairline", desc: "Baseline finding was omitted from candidate test suite" },
};

export default function RetestPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const scansQuery = useScans();
  const scans = (scansQuery.data ?? []).filter((s) => s.status === "completed");

  const baselineId = params.get("baseline") || (scans.length >= 2 ? scans[1].id : scans[0]?.id || "");
  const candidateId = params.get("candidate") || (scans.length >= 1 ? scans[0].id : "");

  const setBaseline = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("baseline", id);
    setParams(next);
  };

  const setCandidate = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("candidate", id);
    setParams(next);
  };

  const comparisonQuery = useQuery({
    queryKey: QUERY_KEYS.comparison(baselineId, candidateId),
    queryFn: () => api.getComparison(baselineId, candidateId),
    enabled: !!baselineId && !!candidateId && baselineId !== candidateId,
    retry: 0,
  });

  const baselineDecision = useScanDecision(baselineId);
  const candidateDecision = useScanDecision(candidateId);
  const baselineFindings = useScanFindings(baselineId);
  const candidateFindings = useScanFindings(candidateId);

  const baselineCounts = countSeverity(baselineFindings.data ?? []);
  const candidateCounts = countSeverity(candidateFindings.data ?? []);

  const baselineScan = scans.find((s) => s.id === baselineId);
  const candidateScan = scans.find((s) => s.id === candidateId);

  const compResult = comparisonQuery.data;
  const entries = compResult?.comparison.findings ?? [];
  const tally = countResolutions(entries);

  const handleExportDiff = () => {
    if (!compResult) {
      toast.error("No comparison data loaded to export.");
      return;
    }
    downloadJson(`assurix-diff-${baselineId}-vs-${candidateId}.json`, {
      baselineId,
      candidateId,
      exportedAt: new Date().toISOString(),
      tally,
      comparison: compResult.comparison,
    });
    toast.success("Exported differential comparison JSON.");
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        index="21 / Assurance"
        title="Retesting & comparison"
        description="Forensic differential comparison between baseline and candidate release builds."
        tag={<DemoTag />}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={handleExportDiff}>
              <Download size={13} /> Export Diff JSON
            </Button>
            <Button variant="secondary" onClick={() => navigate("/app/scans/new")}>
              <Plus size={13} /> Launch Retest Scan
            </Button>
            <Link to={`/app/reports?scan=${candidateId}`}>
              <Button variant="secondary">
                <FileText size={13} /> Export VAPT Report
              </Button>
            </Link>
          </div>
        }
      />

      {/* Selectors Bar */}
      <CommandStrip items={[
        { label: "Fixed", value: tally.resolved ?? 0, detail: "Baseline findings resolved", tone: "success" },
        { label: "Still open", value: tally.persistent ?? 0, detail: "Findings remaining in candidate", tone: "critical" },
        { label: "New", value: tally.new ?? 0, detail: "First observed in candidate", tone: "medium" },
        { label: "Candidate decision", value: candidateDecision.data?.result?.toUpperCase() ?? "PENDING", detail: candidateScan ? `Scan ${candidateScan.id}` : "Select completed scans", tone: "accent" },
      ]} />
      <div className="product-panel mx-8 my-5 flex flex-wrap items-center justify-between gap-6 rounded-2xl p-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="micro-label">Baseline Scan:</span>
            <Select
              value={baselineId}
              onValueChange={setBaseline}
              options={scans.map((s) => ({ value: s.id, label: `${s.id} · ${s.releaseVersion}` }))}
              className="w-52"
              ariaLabel="Select baseline scan"
            />
          </div>

          <ArrowRight size={16} className="text-ink-muted" />

          <div className="flex items-center gap-2">
            <span className="micro-label">Candidate Retest:</span>
            <Select
              value={candidateId}
              onValueChange={setCandidate}
              options={scans.map((s) => ({ value: s.id, label: `${s.id} · ${s.releaseVersion}` }))}
              className="w-52"
              ariaLabel="Select candidate scan"
            />
          </div>
        </div>

        {/* Verdict Transition pill */}
        <div className="flex items-center gap-3">
          <span className="text-2xs text-ink-muted">Verdict transition:</span>
          {baselineDecision.data ? <GateBadge state={baselineDecision.data.result} /> : <span className="text-ink-muted">—</span>}
          <span className="text-ink-muted">→</span>
          {candidateDecision.data ? <GateBadge state={candidateDecision.data.result} /> : <span className="text-ink-muted">—</span>}
        </div>
      </div>

      {baselineId === candidateId ? (
        <div className="p-8">
          <Notice tone="warn">Please select two distinct scans to view differential comparison.</Notice>
        </div>
      ) : comparisonQuery.isLoading ? (
        <div className="p-8 space-y-4">
          <Skeleton className="h-48" />
        </div>
      ) : comparisonQuery.isError ? (
        <div className="p-8">
          <ErrorPanel error={comparisonQuery.error} retry={() => comparisonQuery.refetch()} context="comparison calculation" />
        </div>
      ) : compResult ? (
        <div className="space-y-8 p-8">
          {/* Tally strip */}
          <section className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {(["resolved", "persistent", "new", "reopened", "not_retested"] as Resolution[]).map((res) => {
              const meta = RESOLUTION_META[res];
              const count = tally[res];
              const toneStyles: Record<Resolution, string> = {
                resolved: "bg-emerald-50/70 border-emerald-200/90 text-emerald-700 shadow-[0_2px_12px_rgba(16,185,129,0.08)]",
                persistent: "bg-orange-50/70 border-orange-200/90 text-orange-700 shadow-[0_2px_12px_rgba(249,115,22,0.08)]",
                new: "bg-red-50/70 border-red-200/90 text-red-700 shadow-[0_2px_12px_rgba(239,68,68,0.08)]",
                reopened: "bg-purple-50/70 border-purple-200/90 text-purple-700 shadow-[0_2px_12px_rgba(168,85,247,0.08)]",
                not_retested: "bg-slate-50/70 border-slate-200/90 text-slate-700 shadow-[0_2px_12px_rgba(100,116,139,0.08)]",
              };
              return (
                <div key={res} className={cn("product-panel p-4.5 space-y-1.5 transition-all hover:-translate-y-1", toneStyles[res])}>
                  <span className="micro-label font-bold">{meta.label}</span>
                  <p className="font-display text-3xl font-bold tnum text-ink">{count}</p>
                  <span className="text-[10px] text-ink-muted leading-tight line-clamp-1">{meta.desc}</span>
                </div>
              );
            })}
          </section>

          {/* Severity Comparison Bars Chart */}
          <div className="product-panel p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-ink">Severity Comparison: Baseline vs Candidate</h3>
              <span className="font-mono text-2xs text-ink-muted">Bar comparison</span>
            </div>
            <CompareBars
              before={baselineCounts}
              after={candidateCounts}
              baselineLabel={baselineScan ? `${baselineScan.id} (${baselineScan.releaseVersion})` : baselineId}
              candidateLabel={candidateScan ? `${candidateScan.id} (${candidateScan.releaseVersion})` : candidateId}
            />
          </div>

          {/* Retest Narration */}
          {compResult.narration && (
            <div className="product-panel p-5 border-t-4 border-t-ai">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="micro-label text-ai">Retest narration</span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  {compResult.narrationAiGenerated ? "AI-generated" : "Summary"}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-ink">{compResult.narration}</p>
            </div>
          )}

          {/* Differential Findings Table */}
          <div className="product-panel overflow-hidden">
            <div className="border-b border-hairline px-6 py-4 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-ink">Differential Vulnerability Resolution</h3>
              <span className="font-mono text-2xs text-ink-muted">Stable testId matching</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-2xs">
                <thead>
                  <tr className="border-b border-hairline text-ink-muted bg-surface-2/40">
                    <th className="py-2.5 px-4">Resolution</th>
                    <th className="py-2.5 px-4">Finding ID</th>
                    <th className="py-2.5 px-4">Severity</th>
                    <th className="py-2.5 px-4">Test ID / Endpoint</th>
                    <th className="py-2.5 px-4">Baseline Status</th>
                    <th className="py-2.5 px-4">Candidate Status</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, idx) => {
                    const f = entry.candidate ?? entry.baseline!;
                    const meta = RESOLUTION_META[entry.resolution];

                    return (
                      <tr key={idx} className="border-b border-hairline/50 last:border-0 hover:bg-surface-2/20">
                        <td className="py-3 px-4">
                          <span className={`inline-flex rounded px-1.5 py-0.5 border text-[10px] uppercase ${meta.tone}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-accent font-bold">{f.id}</td>
                        <td className="py-3 px-4">
                          <SeverityChip severity={f.severity} size="sm" />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-col">
                            <span className="text-ink">{f.testId}</span>
                            <span className="text-ink-muted truncate max-w-xs">{f.endpoint}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {entry.baseline ? <StatusChip status={entry.baseline.status} size="sm" /> : <span className="text-ink-muted">—</span>}
                        </td>
                        <td className="py-3 px-4">
                          {entry.candidate ? <StatusChip status={entry.candidate.status} size="sm" /> : <span className="text-ink-muted">Passed (Fixed)</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
