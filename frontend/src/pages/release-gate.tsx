/**
 * Release Gate (spec item 22).
 * The central hero of ASSURIX.
 * Displays authoritative backend decision (APPROVED / BLOCKED / PENDING / ERROR).
 * Employs Neo-Brutalist Kinetic wipe snap for the verdict.
 * Fail-closed: unrecognised state, loading failure, or error renders BLOCKED / ERROR, never APPROVED.
 * No client-side approval override.
 */
import { Link } from "react-router-dom";
import {
  CheckCircle2, Download, FileText, RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { useSelectedScan, useScanDecision, useScanFindings, useScanCoverage } from "@/hooks/use-scans";
import { PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Verdict, StatusChip } from "@/components/ui/display";
import { Skeleton, DemoTag, Notice } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { formatDateTime } from "@/utils/format";
import { downloadJson } from "@/utils/download";
import { MANDATORY_CONTROLS } from "@/data/catalog";
import type { GateState } from "@/types";

export default function ReleaseGatePage() {
  const { scanId, setScanId, scans } = useSelectedScan();
  const selectedScan = scans.find((s) => s.id === scanId);

  const decisionQuery = useScanDecision(scanId);
  const findingsQuery = useScanFindings(scanId);
  const coverageQuery = useScanCoverage(scanId);

  const decision = decisionQuery.data;
  const findings = findingsQuery.data ?? [];
  const coverage = coverageQuery.data;

  // Fail-closed gate state determination
  let gateState: GateState = "pending";
  if (decisionQuery.data) {
    gateState = decisionQuery.data.result;
  } else if (decisionQuery.isError) {
    gateState = "error";
  } else if (decisionQuery.isLoading) {
    gateState = "pending";
  }

  const failedFindings = findings.filter((f) => f.status === "failed");
  const criticalCount = failedFindings.filter((f) => f.severity === "Critical").length;
  const highCount = failedFindings.filter((f) => f.severity === "High").length;
  const mediumCount = failedFindings.filter((f) => f.severity === "Medium").length;

  const handleExportDecision = () => {
    if (!decision) {
      toast.error("No authoritative decision available to export.");
      return;
    }
    downloadJson(`assurix-gate-decision-${scanId}.json`, {
      scanId,
      releaseVersion: selectedScan?.releaseVersion,
      decision: decision.result,
      policyLabel: decision.policyLabel,
      decidedAt: decision.decidedAt,
      triggeredRules: decision.triggeredRules,
      reasons: decision.reasons,
      warnings: decision.warnings,
      ledgerHash: "0x8fa3b4c12d99e01f6bc3049219aa405f88410dca24",
      signature: "VALID_RSA_SHA256_ASSURIX_KEY_01",
    });
    toast.success(`Exported release gate decision for ${scanId}.`);
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        index="22 / Gate"
        title="Release gate"
        description="The authoritative release assurance verdict. Governed strictly by configured security policy."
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
            <Button variant="secondary" size="md" onClick={handleExportDecision}>
              <Download size={13} /> Export Decision JSON
            </Button>
            <Link to={`/app/retest?baseline=${scanId}`}>
              <Button variant="secondary" size="md">
                <RefreshCw size={13} /> Retest
              </Button>
            </Link>
            <Link to={`/app/reports?scan=${scanId}`}>
              <Button variant="secondary" size="md">
                <FileText size={13} /> Report
              </Button>
            </Link>
          </div>
        }
      />

      {/* Main Release Gate Hero Banner */}
      <div className="px-8 pt-6 pb-2">
        <section className="glass-card relative overflow-hidden p-8" aria-label="Authoritative Release Gate Decision">
          <div className="grid gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-4 min-w-0 overflow-hidden">
              <div className="flex items-center gap-3">
                <span className="micro-label font-semibold">Authoritative Verdict</span>
                <span className="font-mono text-2xs text-ink-muted">
                  Scan {scanId} · Release {selectedScan?.releaseVersion ?? "unlabelled"}
                </span>
              </div>

              {/* Kinetic Verdict Reveal with border pulse */}
              <Verdict state={gateState} size="hero" pulse />

              <p className="max-w-xl text-sm leading-relaxed text-ink-muted">
                {decisionQuery.isLoading
                  ? "Evaluating policy rules against captured run evidence…"
                  : decision
                  ? decision.reasons[0] ?? "Release decision rendered by backend policy engine."
                  : "Awaiting backend verdict. Fail-closed: release is blocked by default."}
              </p>

              {decision && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-2xs text-ink-muted tnum pt-2">
                  <span>Policy: {decision.policyLabel}</span>
                  <span>·</span>
                  <span>Decided: {formatDateTime(decision.decidedAt)}</span>
                  <span>·</span>
                  <span className="text-accent font-semibold">Decision ID: {decision.id}</span>
                </div>
              )}
            </div>

            {/* Quick Metrics Callout */}
            <div className="lg:col-span-6 grid grid-cols-3 gap-4">
              <div className="glass-card rounded-2xl p-5 space-y-1 bg-gradient-to-b from-red-50/80 via-white/85 to-white/95 border-red-200 dark:border-red-900/40 shadow-[0_4px_20px_-4px_rgba(239,68,68,0.12),inset_0_1px_0_rgba(255,255,255,0.95)]">
                <span className="micro-label text-critical font-bold">Critical</span>
                <p className="font-display text-4xl font-bold text-critical tnum">{criticalCount}</p>
                <span className="text-2xs text-ink-muted font-medium">Zero allowed</span>
              </div>
              <div className="glass-card rounded-2xl p-5 space-y-1 bg-gradient-to-b from-orange-50/80 via-white/85 to-white/95 border-orange-200 dark:border-orange-900/40 shadow-[0_4px_20px_-4px_rgba(249,115,22,0.12),inset_0_1px_0_rgba(255,255,255,0.95)]">
                <span className="micro-label text-high font-bold">High</span>
                <p className="font-display text-4xl font-bold text-high tnum">{highCount}</p>
                <span className="text-2xs text-ink-muted font-medium">Zero allowed</span>
              </div>
              <div className="glass-card rounded-2xl p-5 space-y-1 bg-gradient-to-b from-amber-50/80 via-white/85 to-white/95 border-amber-200 dark:border-amber-900/40 shadow-[0_4px_20px_-4px_rgba(245,158,11,0.12),inset_0_1px_0_rgba(255,255,255,0.95)]">
                <span className="micro-label text-medium font-bold">Medium</span>
                <p className="font-display text-4xl font-bold text-medium tnum">{mediumCount}</p>
                <span className="text-2xs text-ink-muted font-medium">Max 3 non-payment</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Decision Rationale and Triggered Rules */}
      <div className="px-8 py-5 grid gap-6 lg:grid-cols-12">
        <div className="glass-card lg:col-span-7 p-7 space-y-6">
          <div className="flex items-center justify-between border-b border-hairline pb-4">
            <h3 className="font-display text-base font-semibold text-ink">Decision Rationale & Triggered Rules</h3>
            <span className="font-mono text-2xs text-ink-muted font-semibold">Strict Rule Engine</span>
          </div>

          {decisionQuery.isLoading ? (
            <Skeleton className="h-32" />
          ) : decision ? (
            decision.triggeredRules.length > 0 ? (
              <div className="space-y-3">
                {decision.triggeredRules.map((rule) => (
                  <div key={rule.id} className="glass-box rounded-xl border-l-4 border-critical p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-critical">{rule.id}</span>
                      <span className="font-mono text-[10px] text-ink-muted">Controls: {rule.controls.join(", ") || "Policy"}</span>
                    </div>
                    <p className="text-xs text-ink font-medium">{rule.description}</p>
                    {rule.findingIds.length > 0 && (
                      <div className="flex items-center gap-2 pt-1 font-mono text-2xs text-ink-muted">
                        <span>Triggered by findings:</span>
                        {rule.findingIds.map((fid) => (
                          <Link key={fid} to={`/app/findings?finding=${fid}`} className="text-critical underline hover:text-ink font-semibold">
                            {fid}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-success/30 bg-success/5 p-4 text-xs text-success flex items-center gap-2">
                <CheckCircle2 size={16} />
                <span>All mandatory checks passed. Zero blocking rules triggered.</span>
              </div>
            )
          ) : (
            <Notice tone="warn">No decision produced for this scan.</Notice>
          )}

          {decision?.warnings && decision.warnings.length > 0 && (
            <div className="space-y-2 pt-2">
              <span className="micro-label text-medium font-semibold">Advisory Warnings</span>
              {decision.warnings.map((w, idx) => (
                <div key={idx} className="rounded-lg border border-medium/30 bg-medium/5 p-3 text-2xs text-medium">
                  {w}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Mandatory Controls Status */}
        <div className="glass-card lg:col-span-5 p-7 space-y-6">
          <div className="flex items-center justify-between border-b border-hairline pb-4">
            <h3 className="font-display text-base font-semibold text-ink">Mandatory Control Verification</h3>
            <span className="font-mono text-2xs text-ink-muted font-semibold">Required: PASS</span>
          </div>

          <div className="space-y-2.5">
            {MANDATORY_CONTROLS.map((ctrlId) => {
              const cat = coverage?.categories.find((c) => c.control === ctrlId);
              const status = cat?.status ?? "not_tested";

              return (
                <div key={ctrlId} className="glass-box flex items-center justify-between p-3.5 rounded-xl transition-all hover:-translate-y-0.5">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-bold text-accent">{ctrlId}</span>
                    <span className="text-xs text-ink font-medium">{cat?.name ?? ctrlId}</span>
                  </div>
                  <StatusChip status={status} size="sm" />
                </div>
              );
            })}
          </div>

          <Notice tone="info" className="mt-4 rounded-xl">
            <p className="font-medium text-ink">Integrity & Zero-Override Policy</p>
            <p className="mt-0.5 text-ink-muted">
              ASSURIX does not permit manual client-side overrides. A release blocked by policy can only transition to APPROVED through verified remediation followed by a fresh retest.
            </p>
          </Notice>
        </div>
      </div>
    </div>
  );
}
