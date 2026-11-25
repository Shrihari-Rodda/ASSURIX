import { Play, Sparkles, ShieldCheck, Cpu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice, Skeleton } from "@/components/ui/feedback";
import { Tooltip } from "@/components/ui/overlay";
import { cn } from "@/utils/cn";
import type { PlannedTest, ProjectPlanResult } from "@/types";

function SourceBadge({ source }: { source: PlannedTest["source"] }) {
  if (source === "ai_plan") {
    return (
      <Tooltip content="Proposed by AI; executed and judged by deterministic code">
        <span className="inline-flex items-center gap-1 rounded-[3px] border border-ai/40 bg-ai/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ai">
          <Sparkles size={10} aria-hidden /> AI
        </span>
      </Tooltip>
    );
  }
  if (source === "baseline") {
    return (
      <span className="inline-flex items-center gap-1 rounded-[3px] border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent">
        <ShieldCheck size={10} aria-hidden /> Baseline
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-[3px] border border-hairline bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-muted">
      <Cpu size={10} aria-hidden /> Rule
    </span>
  );
}

export function PlanReview({
  plan,
  loading,
  error,
  starting,
  authConfirmed,
  onStartScan,
}: {
  plan: ProjectPlanResult | null;
  loading: boolean;
  error: string | null;
  starting: boolean;
  authConfirmed: boolean;
  onStartScan: () => void;
}) {
  if (loading) {
    return (
      <div className="space-y-3 rounded-[4px] border border-hairline bg-surface-1 p-4">
        <span className="micro-label">Generating test plan…</span>
        <Skeleton className="h-28" />
      </div>
    );
  }

  if (error) {
    return (
      <Notice tone="warn">
        Could not load test plan ({error}). You can still start the scan with default rules.
      </Notice>
    );
  }

  if (!plan) return null;

  const aiCount = plan.tests.filter((t) => t.source === "ai_plan").length;
  const baselineCount = plan.tests.filter((t) => t.source === "baseline").length;
  const ruleCount = plan.tests.filter((t) => t.source === "rule").length;

  return (
    <div className="space-y-3 rounded-[4px] border border-hairline bg-surface-1 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="micro-label">Test plan review</span>
          <p className="mt-1 font-mono text-2xs text-ink">
            {plan.tests.length} tests: {aiCount} AI, {baselineCount} baseline, {ruleCount} rule
          </p>
        </div>
        <Button
          variant="primary"
          magnetic
          onClick={onStartScan}
          loading={starting}
          disabled={!authConfirmed}
        >
          <Play size={13} aria-hidden /> Run scan
        </Button>
      </div>

      {plan.source === "fallback" && (
        <p className="rounded-[3px] border border-hairline bg-surface-2 px-3 py-2 text-2xs text-ink-muted">
          AI planner unavailable, using rule-based plan{plan.note ? ` — ${plan.note}` : "."}
        </p>
      )}

      <div className="max-h-60 overflow-y-auto rounded-[4px] border border-hairline">
        <table className="w-full border-collapse text-left text-2xs">
          <thead className="sticky top-0 bg-surface-2 text-[10px] uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="px-3 py-2 font-mono">Endpoint</th>
              <th className="px-3 py-2 font-mono">Template</th>
              <th className="px-3 py-2 font-mono">OWASP</th>
              <th className="px-3 py-2 font-mono">Reason</th>
              <th className="px-3 py-2 font-mono">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {plan.tests.map((t, i) => (
              <tr key={`${t.endpoint}-${t.testId}-${i}`} className={cn("hover:bg-surface-2/60")}>
                <td className="px-3 py-2 font-mono text-ink">{t.endpoint}</td>
                <td className="px-3 py-2 font-mono text-ink-muted">{t.testId}</td>
                <td className="px-3 py-2 font-mono text-accent">{t.control ?? "—"}</td>
                <td className="px-3 py-2 text-ink-muted">{t.reason}</td>
                <td className="px-3 py-2">
                  <SourceBadge source={t.source} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
