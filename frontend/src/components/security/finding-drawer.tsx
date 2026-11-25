/**
 * Finding details (spec item 12): full drawer with analysis, evidence and
 * remediation tabs. The finding-ID chip shares a layoutId with the table
 * row so the drawer morphs from the row (spec §4.2) and stays interruptible.
 */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, FlaskConical, RefreshCcw, Sparkles } from "lucide-react";
import { Drawer, Tooltip } from "@/components/ui/overlay";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { SeverityChip, StatusChip } from "@/components/ui/display";
import { CopyButton, Skeleton, SyntheticTag } from "@/components/ui/feedback";
import { EvidenceSlip } from "./evidence-slip";
import { AiAnalyst } from "./ai-analyst";
import { useQuery } from "@tanstack/react-query";
import { api, QUERY_KEYS, isDemoMode } from "@/services";
import { formatDateTime } from "@/utils/format";
import { TEST_BY_ID } from "@/data/catalog";
import type { Finding } from "@/types";

function MetaRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-hairline py-2 last:border-b-0">
      <span className="micro-label">{label}</span>
      <span className="text-right font-mono text-2xs text-ink">{children}</span>
    </div>
  );
}

export function FindingDetailsDrawer({
  finding,
  onClose,
}: {
  finding: Finding | null;
  onClose: () => void;
}) {
  const [tab, setTab] = useState("analysis");
  const [aiOpen, setAiOpen] = useState(false);
  const reduced = useReducedMotion();
  const navigate = useNavigate();

  const evidenceQuery = useQuery({
    queryKey: QUERY_KEYS.evidence(finding?.runId ?? "none"),
    queryFn: () => api.listEvidence(finding!.runId),
    enabled: !!finding && tab === "evidence",
    retry: 0,
  });

  if (!finding) return null;
  const template = TEST_BY_ID[finding.testId];
  const evidenceForFinding = (evidenceQuery.data ?? []).filter((e) => e.linkedFindingId === finding.id);

  return (
    <>
      <Drawer
        open={!!finding}
        onOpenChange={(o) => !o && onClose()}
        title={
          <motion.span layoutId={reduced ? undefined : `finding-id-${finding.id}`} className="inline-flex">
            <span className="font-mono text-base text-accent">{finding.id}</span>
          </motion.span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <SeverityChip severity={finding.severity} size="sm" />
            <StatusChip status={finding.status} size="sm" />
            {finding.aiTriage && (
              <span
                title="Advisory AI triage only — never alters severity or status"
                className="inline-flex items-center gap-1 rounded-[3px] border border-ai/35 bg-ai/10 px-1.5 py-0.5 font-mono text-[10px] text-ai"
              >
                <Sparkles size={10} aria-hidden />
                AI triage (advisory): {finding.aiTriage.startsWith("needs_human_review") ? "needs human review" : "likely real"}
              </span>
            )}
            <span className="font-mono text-2xs text-ink-muted">{finding.endpoint}</span>
            {isDemoMode() && <SyntheticTag />}
          </span>
        }
        footer={
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton value={finding.id} label="Copy ID" size={13} />
            <Button size="sm" variant="secondary" onClick={() => setTab("evidence")}>
              <FlaskConical size={12} aria-hidden /> Evidence
            </Button>
            <Tooltip content="Opens the AI analyst (assistive only — it cannot change severity or decisions).">
              <Button size="sm" variant="ai" onClick={() => setAiOpen(true)}>
                <Sparkles size={12} aria-hidden /> Explain with AI
              </Button>
            </Tooltip>
            <Button size="sm" variant="primary" onClick={() => navigate(`/app/retest?baseline=${finding.runId}`)}>
              <RefreshCcw size={12} aria-hidden /> Request retest
            </Button>
          </div>
        }
      >
        <Tabs value={tab} onValueChange={setTab} className="px-6 py-4">
          <TabsList ariaLabel="Finding details sections">
            <TabsTrigger value="analysis">Analysis</TabsTrigger>
            <TabsTrigger value="evidence" count={finding.evidenceIds.length}>Evidence</TabsTrigger>
            <TabsTrigger value="remediation">Remediation</TabsTrigger>
          </TabsList>

          <TabsContent value="analysis" className="pt-4">
            <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
              <MetaRow label="Test ID">{finding.testId}</MetaRow>
              <MetaRow label="Template">{template?.name ?? finding.testId}</MetaRow>
              <MetaRow label="OWASP mapping">
                {finding.control}
                {finding.controlSecondary ? ` · ${finding.controlSecondary}` : ""}
              </MetaRow>
              <MetaRow label="Detection source">{finding.source}</MetaRow>
              <MetaRow label="Confidence">{finding.confidence}</MetaRow>
              <MetaRow label="Module">{finding.module ?? "—"}</MetaRow>
              <MetaRow label="Scan / run">{finding.runId}</MetaRow>
              <MetaRow label="Detected">
                <time dateTime={finding.timestamp}>{formatDateTime(finding.timestamp)}</time>
              </MetaRow>
              <MetaRow label="Payment endpoint">{finding.paymentEndpoint ? "yes" : "no"}</MetaRow>
              <MetaRow label="Fixed severity mapping">{template?.severity ?? "—"}</MetaRow>
            </div>

            <div className="mt-5 flex flex-col gap-4">
              {finding.aiExplanation ? (
                <section className="rounded-[4px] border border-ai/35 bg-ai/10 px-4 py-3">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <h3 className="micro-label text-ai">AI explanation</h3>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-ai">
                      AI-generated
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-ink">{finding.aiExplanation}</p>
                  {finding.aiTriage && (
                    <p className="mt-2 font-mono text-[10px] text-ink-muted">
                      Advisory triage: {finding.aiTriage}
                    </p>
                  )}
                </section>
              ) : (
                <section className="rounded-[4px] border border-hairline bg-surface-1 px-4 py-3">
                  <h3 className="micro-label mb-1.5">Remediation summary</h3>
                  <p className="text-xs leading-relaxed text-ink-muted">{finding.remediation}</p>
                </section>
              )}
              <section>
                <h3 className="micro-label mb-1.5">Technical description</h3>
                <p className="text-xs leading-relaxed text-ink">{finding.title}</p>
              </section>
              <section>
                <h3 className="micro-label mb-1.5">Business impact</h3>
                <p className="text-xs leading-relaxed text-ink">{finding.businessImpact}</p>
              </section>
              <section className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-[4px] border border-hairline bg-surface-1 px-4 py-3">
                  <h3 className="micro-label mb-1.5">Expected behaviour</h3>
                  <p className="text-2xs leading-relaxed text-ink-muted">{finding.expectedBehaviour}</p>
                </div>
                <div className="rounded-[4px] border border-critical/30 bg-critical/5 px-4 py-3">
                  <h3 className="micro-label mb-1.5 text-critical">Observed behaviour</h3>
                  <p className="text-2xs leading-relaxed text-ink">{finding.observedSummary}</p>
                </div>
              </section>
            </div>
          </TabsContent>

          <TabsContent value="evidence" className="pt-4">
            {evidenceQuery.isLoading ? (
              <div className="flex flex-col gap-3 py-2">
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
              </div>
            ) : evidenceQuery.isError ? (
              <p className="rounded-[4px] border border-hairline bg-surface-1 px-4 py-3 text-2xs text-ink-muted">
                Evidence list endpoint is not confirmed for the backend yet. In demo mode, redacted HTTP exchanges appear here.
              </p>
            ) : evidenceForFinding.length === 0 ? (
              <p className="rounded-[4px] border border-hairline bg-surface-1 px-4 py-3 text-2xs text-ink-muted">
                No evidence stored for this finding — the result carries no stored artifact ("no evidence, no finding" does not allow one).
              </p>
            ) : (
              <div className="flex flex-col gap-4">
                {evidenceForFinding.map((e) => (
                  <EvidenceSlip key={e.id} evidence={e} />
                ))}
              </div>
            )}
            <div className="mt-4">
              <Link to="/app/evidence" className="inline-flex items-center gap-1 text-2xs text-accent hover:underline">
                Open evidence vault <ArrowUpRight size={11} aria-hidden />
              </Link>
            </div>
          </TabsContent>

          <TabsContent value="remediation" className="pt-4">
            <div className="rounded-[4px] border border-success/30 bg-success/5 px-4 py-3">
              <h3 className="micro-label mb-1.5 text-success">Recommended fix</h3>
              <p className="text-xs leading-relaxed text-ink">{finding.remediation}</p>
            </div>
            <div className="mt-4 rounded-[4px] border border-hairline bg-surface-1 px-4 py-3">
              <h3 className="micro-label mb-1.5">Retest history</h3>
              <p className="text-2xs leading-relaxed text-ink-muted">
                Detected in run {finding.runId}. A fix is only marked <span className="text-success">Fixed and Verified</span> after a backend-confirmed retest passes — absence from a diff is never treated as proof (spec item 21).
              </p>
              <Link to={`/app/retest?baseline=${finding.runId}`} className="mt-2 inline-flex items-center gap-1 text-2xs text-accent hover:underline">
                Open retesting & comparison <ArrowUpRight size={11} aria-hidden />
              </Link>
            </div>
          </TabsContent>
        </Tabs>
      </Drawer>

      <AiAnalyst open={aiOpen} onOpenChange={setAiOpen} scanId={finding.runId} findingId={finding.id} />
    </>
  );
}
