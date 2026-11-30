/**
 * VAPT Report Centre (spec item 25).
 * Comprehensive security assessment reports for releases.
 * Sections: executive summary, authorised scope, methodology, tool versions,
 * OWASP coverage, severity summary, detailed findings, remediation, retest comparison,
 * decision rationale, limitations.
 * Preview, PDF/print stylesheet trigger, and JSON export.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Download,
} from "lucide-react";
import { api, QUERY_KEYS, isDemoMode } from "@/services";
import {
  useSelectedScan, useScanDecision, useScanFindings, useScanCoverage
} from "@/hooks/use-scans";
import { CommandStrip, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { Skeleton, DemoTag, Notice, SyntheticTag } from "@/components/ui/feedback";
import { buildReportDocument } from "@/services/report";
import { ReportAssistantWidget } from "@/components/security/report-assistant-widget";
import { formatDateTime } from "@/utils/format";
import type { ReportDocument } from "@/types";

export default function ReportsPage() {
  const { scanId, setScanId, scans } = useSelectedScan();
  const selectedScan = scans.find((s) => s.id === scanId);
  const demo = isDemoMode();

  const decisionQuery = useScanDecision(scanId);
  const findingsQuery = useScanFindings(scanId);
  const coverageQuery = useScanCoverage(scanId);
  const policyQuery = useQuery({ queryKey: QUERY_KEYS.policy, queryFn: () => api.getPolicy() });

  const baselineScan = selectedScan?.linkedScanId
    ? scans.find((s) => s.id === selectedScan.linkedScanId) ?? null
    : null;

  const comparisonQuery = useQuery({
    queryKey: QUERY_KEYS.comparison(selectedScan?.linkedScanId ?? "", scanId ?? ""),
    queryFn: () => api.getComparison(selectedScan!.linkedScanId!, scanId!),
    enabled: !!selectedScan?.linkedScanId && !!scanId,
    retry: 0,
  });

  const summaryQuery = useQuery({
    queryKey: ["run-summary", scanId] as const,
    queryFn: () => api.getRunSummary(scanId!),
    enabled: !!scanId,
    retry: 0,
  });

  const reportDoc: ReportDocument | null = useMemo(() => {
    if (!selectedScan) return null;
    return buildReportDocument({
      scan: selectedScan,
      projectName: "MerchantPay Portal",
      findings: findingsQuery.data ?? [],
      coverage: coverageQuery.data ?? null,
      decision: decisionQuery.data ?? null,
      policy: policyQuery.data ?? null,
      comparison: comparisonQuery.data?.comparison ?? null,
      baselineScan,
      synthetic: demo,
      assembler: "ASSURIX Security Platform v0.1.0",
    });
  }, [selectedScan, findingsQuery.data, coverageQuery.data, decisionQuery.data, policyQuery.data, comparisonQuery.data, baselineScan, demo]);

  const handleDownloadPdf = async () => {
    if (!scanId) return;
    if (!demo) {
      const url = await api.getReportUrl(scanId, "pdf");
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
        return;
      }
    }
    window.print();
  };

  const handleDownloadJson = () => {
    if (!reportDoc) return;
    const blob = new Blob([JSON.stringify(reportDoc, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `VAPT-Report-${scanId}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="flex flex-col">
      <div className="no-print">
        <PageHeader
          index="25 / Reports"
          title="VAPT report centre"
          description="Authoritative, evidence-backed penetration testing and release assurance reports."
          tag={<DemoTag />}
          actions={
            <div className="flex items-center gap-2">
              <span className="text-2xs text-ink-muted">Scan:</span>
              <Select
                value={scanId}
                onValueChange={setScanId}
                options={scans.map((s) => ({ value: s.id, label: `${s.id} · ${s.releaseVersion}` }))}
                className="w-48"
                ariaLabel="Select scan"
              />
              <Button variant="secondary" onClick={handleDownloadJson} disabled={!reportDoc}>
                <Download size={13} /> Export JSON
              </Button>
              <Button variant="primary" onClick={handleDownloadPdf} disabled={!reportDoc}>
                <Download size={13} /> Download PDF
              </Button>
            </div>
          }
        />
      </div>

      <CommandStrip items={[
        { label: "Report scan", value: selectedScan?.id ?? "None", detail: selectedScan?.releaseVersion ?? "Select a completed scan", tone: "accent" },
        { label: "Decision", value: decisionQuery.data?.result?.toUpperCase() ?? "PENDING", detail: "Backend release decision", tone: decisionQuery.data?.result === "approved" ? "success" : decisionQuery.data?.result === "blocked" ? "critical" : "muted" },
        { label: "Findings", value: findingsQuery.data?.length ?? 0, detail: "Stored findings in report", tone: "muted" },
        { label: "Coverage", value: coverageQuery.data ? `${coverageQuery.data.executedCount}/${coverageQuery.data.totalControls}` : "—", detail: "Executed controls", tone: "accent" },
      ]} />

      {findingsQuery.isLoading || decisionQuery.isLoading ? (
        <div className="p-8 space-y-4">
          <Skeleton className="h-64" />
        </div>
      ) : !reportDoc ? (
        <div className="p-8">
          <Notice tone="warn">No report document available for this scan.</Notice>
        </div>
      ) : (
        <div className="print-surface product-panel mx-auto w-full max-w-4xl p-8 space-y-8 my-6 shadow-md">
          {/* Report Cover / Header */}
          <div className="border-b-2 border-hairline pb-6">
            <div className="flex items-center justify-between">
              <span className="font-display text-xl font-bold tracking-wider text-accent">ASSURIX</span>
              <span className="font-mono text-2xs text-ink-muted">{reportDoc.assembler}</span>
            </div>
            <h1 className="mt-4 font-display text-2xl font-bold text-ink">{reportDoc.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-4 font-mono text-2xs text-ink-muted">
              <span>Generated: {formatDateTime(reportDoc.generatedAt)}</span>
              <span>·</span>
              <span>Target Scope: {selectedScan?.baseUrl}</span>
              {reportDoc.synthetic && (
                <>
                  <span>·</span>
                  <SyntheticTag />
                </>
              )}
            </div>
          </div>

          {/* Report Sections */}
          <div className="space-y-8">
            {summaryQuery.data && (
              <section className="space-y-2 rounded-xl border border-ai/30 bg-ai/5 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-ink">Executive summary</h2>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-ai">
                    {summaryQuery.data.aiGenerated ? "AI-generated" : "Deterministic summary"}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-ink">{summaryQuery.data.summary}</p>
              </section>
            )}
            {reportDoc.sections.map((sec) => (
              <section key={sec.key} className="space-y-3">
                <h2 className="font-display text-base font-bold text-ink border-b border-hairline/60 pb-1">
                  {sec.title}
                </h2>
                <div className="space-y-2 text-xs leading-relaxed text-ink-muted">
                  {sec.paragraphs.map((p, i) => (
                    <p key={i} className="whitespace-pre-wrap">{p}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>

          {/* Footer Statement */}
          <div className="border-t border-hairline pt-6 text-[11px] text-ink-muted leading-relaxed">
            <p>
              This report constitutes a point-in-time security release decision generated from automated rule evaluations over verified HTTP exchanges. It does not certify full OWASP compliance or guarantee freedom from vulnerabilities.
            </p>
          </div>
        </div>
      )}
      {reportDoc && <ReportAssistantWidget scanId={scanId} />}
    </div>
  );
}
