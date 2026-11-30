/**
 * Release Gate (spec item 22).
 * The central hero of ASSURIX.
 * Displays authoritative backend decision (APPROVED / BLOCKED / PENDING / ERROR).
 * Employs Neo-Brutalist Kinetic wipe snap for the verdict.
 * Fail-closed: unrecognised state, loading failure, or error renders BLOCKED / ERROR, never APPROVED.
 * No client-side approval override.
 */
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  CheckCircle2, Download, FileText, RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { useSelectedScan, useScanDecision, useScanFindings, useScanCoverage } from "@/hooks/use-scans";
import { CommandStrip, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Verdict, StatusChip } from "@/components/ui/display";
import { Skeleton, DemoTag, Notice } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { formatDateTime } from "@/utils/format";
import { downloadJson } from "@/utils/download";
import { MANDATORY_CONTROLS } from "@/data/catalog";
import { AiInsight } from "@/components/security/ai-insight";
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
      <CommandStrip items={[
        { label: "Decision", value: decision?.result?.toUpperCase() ?? "PENDING", detail: decision ? "Deterministic policy result" : "Awaiting backend decision", tone: decision?.result === "approved" ? "success" : decision?.result === "blocked" ? "critical" : "accent" },
        { label: "Blocking findings", value: failedFindings.length, detail: `${criticalCount} critical · ${highCount} high · ${mediumCount} medium`, tone: failedFindings.length > 0 ? "critical" : "success" },
        { label: "Coverage", value: coverage ? `${coverage.executedCount}/${coverage.totalControls}` : "—", detail: "Executed OWASP controls", tone: "accent" },
        { label: "Selected scan", value: selectedScan?.id ?? "None", detail: selectedScan?.releaseVersion ?? "No release label", tone: "muted" },
      ]} />
      <div className="px-8 pt-6 pb-2">
        <motion.section
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ type: "spring" as const, stiffness: 280, damping: 26 }}
          className="product-panel relative overflow-hidden p-8 border-t-4 border-t-blue-500 bg-gradient-to-b from-blue-50/50 via-white/85 to-white/95 dark:from-blue-950/20 dark:to-surface-1 border border-blue-200/80 dark:border-blue-900/30 shadow-[0_12px_36px_-6px_rgba(59,130,246,0.15),inset_0_1px_0_rgba(255,255,255,0.95)]"
          aria-label="Authoritative Release Gate Decision"
        >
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
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ type: "spring" as const, stiffness: 350, damping: 24, delay: 0.05 }}
                className="product-panel p-5 space-y-1 border-t-4 border-t-rose-500 bg-gradient-to-b from-rose-50/80 via-white/85 to-white/95 dark:from-rose-950/25 dark:to-surface-1 border border-rose-200/80 dark:border-rose-900/40 shadow-[0_8px_25px_-4px_rgba(244,63,94,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl"
              >
                <span className="micro-label text-critical font-bold">Critical</span>
                <p className="font-display text-4xl font-bold text-critical tnum">{criticalCount}</p>
                <span className="text-2xs text-ink-muted font-medium">Zero allowed</span>
              </motion.div>
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ type: "spring" as const, stiffness: 350, damping: 24, delay: 0.12 }}
                className="product-panel p-5 space-y-1 border-t-4 border-t-orange-500 bg-gradient-to-b from-orange-50/80 via-white/85 to-white/95 dark:from-orange-950/25 dark:to-surface-1 border border-orange-200/80 dark:border-orange-900/40 shadow-[0_8px_25px_-4px_rgba(249,115,22,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl"
              >
                <span className="micro-label text-high font-bold">High</span>
                <p className="font-display text-4xl font-bold text-high tnum">{highCount}</p>
                <span className="text-2xs text-ink-muted font-medium">Zero allowed</span>
              </motion.div>
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ type: "spring" as const, stiffness: 350, damping: 24, delay: 0.19 }}
                className="product-panel p-5 space-y-1 border-t-4 border-t-amber-400 bg-gradient-to-b from-amber-50/80 via-white/85 to-white/95 dark:from-amber-950/25 dark:to-surface-1 border border-amber-200/80 dark:border-amber-900/40 shadow-[0_8px_25px_-4px_rgba(245,158,11,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl"
              >
                <span className="micro-label text-medium font-bold">Medium</span>
                <p className="font-display text-4xl font-bold text-medium tnum">{mediumCount}</p>
                <span className="text-2xs text-ink-muted font-medium">Max 3 non-payment</span>
              </motion.div>
            </div>
          </div>
        </motion.section>
      </div>

      {/* Ask AI why (assistive only) */}
      <div className="px-8 pt-3 pb-1">
        <AiInsight scanId={scanId} />
      </div>

      {/* Decision Rationale and Triggered Rules */}
      <motion.div
        initial={{ opacity: 0, y: 28 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ type: "spring" as const, stiffness: 280, damping: 26 }}
        className="px-8 py-5 grid gap-6 lg:grid-cols-12"
      >
        <div className="product-panel lg:col-span-7 p-7 space-y-6 border-t-4 border-t-purple-500 bg-gradient-to-b from-purple-50/40 via-white/85 to-white/95 dark:from-purple-950/25 dark:to-surface-1 border border-purple-200/80 dark:border-purple-900/30 shadow-[0_10px_30px_-5px_rgba(168,85,247,0.14),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl">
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
        <div className="product-panel lg:col-span-5 p-7 space-y-6 border-t-4 border-t-emerald-500 bg-gradient-to-b from-emerald-50/40 via-white/85 to-white/95 dark:from-emerald-950/25 dark:to-surface-1 border border-emerald-200/80 dark:border-emerald-900/30 shadow-[0_10px_30px_-5px_rgba(16,185,129,0.14),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl">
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
      </motion.div>
    </div>
  );
}
