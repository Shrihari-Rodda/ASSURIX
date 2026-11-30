/**
 * Settings & AI operations: real backend/AI status, provider connection test,
 * deterministic test catalog, and operating limits. No placeholder controls.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, CheckCircle2, KeyRound, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, QUERY_KEYS } from "@/services";
import { CommandStrip, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Notice, Skeleton } from "@/components/ui/feedback";
import { TEST_CATALOG } from "@/data/catalog";
import type { AiTestResult } from "@/types";

function statusText(value: boolean | null | undefined) {
  return value === null || value === undefined ? "unknown" : value ? "yes" : "no";
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [testResult, setTestResult] = useState<AiTestResult | null>(null);
  const health = useQuery({ queryKey: QUERY_KEYS.health, queryFn: () => api.getHealth(), retry: 0 });
  const aiTest = useMutation({
    mutationFn: () => api.testAi(),
    onSuccess: (result) => {
      setTestResult(result);
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.health });
    },
  });

  const aiState = health.data?.aiConfigError
    ? "CONFIG ERROR"
    : health.data?.aiAvailable === true
      ? "CONNECTED"
      : health.data?.aiEnabled
        ? "UNVERIFIED"
        : "DISABLED";

  return (
    <div className="flex flex-col">
      <PageHeader
        index="Settings / AI operations"
        title="Settings & documentation"
        description="Backend connection status, AI provider verification, supported deterministic tests, and assessment limits."
      />
      <CommandStrip
        items={[
          { label: "Backend", value: health.data?.status?.toUpperCase() ?? "LOADING", detail: health.data?.source ?? "Checking /health", tone: health.isError ? "critical" : "accent" },
          { label: "Engine", value: statusText(health.data?.engineAvailable).toUpperCase(), detail: "Deterministic security engine availability", tone: health.data?.engineAvailable ? "success" : "medium" },
          { label: "AI state", value: aiState, detail: health.data?.aiProvider ? `${health.data.aiProvider} · ${health.data.aiModel ?? "default model"}` : "Provider not reported", tone: aiState === "CONNECTED" ? "success" : aiState === "CONFIG ERROR" ? "critical" : "medium" },
          { label: "Deterministic tests", value: TEST_CATALOG.length, detail: "Templates available to the engine", tone: "accent" },
        ]}
      />

      <div className="mx-6 my-5 grid gap-4 md:mx-8 lg:grid-cols-2">
        <section className="workspace-panel p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="micro-label">AI provider</h2>
            <Bot size={16} className="text-accent" aria-hidden />
          </div>
          {health.isLoading ? (
            <Skeleton className="mt-4 h-28" />
          ) : health.isError ? (
            <Notice tone="warn">Backend health could not be reached.</Notice>
          ) : (
            <dl className="mt-4 space-y-2 text-xs text-ink-muted">
              <div className="flex justify-between gap-4"><dt>Enabled</dt><dd className="text-ink">{statusText(health.data?.aiEnabled)}</dd></div>
              <div className="flex justify-between gap-4"><dt>Provider</dt><dd className="text-ink">{health.data?.aiProvider ?? "not reported"}</dd></div>
              <div className="flex justify-between gap-4"><dt>Model</dt><dd className="text-ink">{health.data?.aiModel ?? "not reported"}</dd></div>
              <div className="flex justify-between gap-4"><dt>Available</dt><dd className="text-ink">{statusText(health.data?.aiAvailable)}</dd></div>
              <div className="flex justify-between gap-4"><dt>Last checked</dt><dd className="text-ink">{health.data?.aiCheckedAt ?? "not checked yet"}</dd></div>
            </dl>
          )}

          {(health.data?.aiConfigError || health.data?.aiLastError) && (
            <div className="mt-4 flex gap-2 border border-medium/30 bg-medium/10 p-3 text-2xs leading-relaxed text-ink">
              <TriangleAlert size={14} className="mt-0.5 shrink-0 text-medium" aria-hidden />
              <span>{health.data.aiConfigError ?? health.data.aiLastError}</span>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button variant="primary" loading={aiTest.isPending} onClick={() => aiTest.mutate()}>
              <KeyRound size={13} aria-hidden /> Test AI connection
            </Button>
            <span className="text-2xs text-ink-muted">Runs a real minimal provider request from the backend. Keys stay server-side.</span>
          </div>

          {aiTest.isError && (
            <p className="mt-4 border border-critical/30 bg-critical/10 p-3 text-2xs text-ink">AI test request failed before a provider result was returned.</p>
          )}
          {testResult && (
            <div className={`mt-4 border p-3 text-2xs leading-relaxed ${testResult.ok ? "border-success/30 bg-success/10" : "border-medium/30 bg-medium/10"}`}>
              <p className="flex items-center gap-2 font-medium text-ink">
                {testResult.ok ? <CheckCircle2 size={14} className="text-success" aria-hidden /> : <TriangleAlert size={14} className="text-medium" aria-hidden />}
                {testResult.ok ? "Provider connected" : "Provider not verified"}
              </p>
              <p className="mt-1 text-ink-muted">
                {testResult.provider ?? "unknown provider"} · {testResult.model ?? "unknown model"}{testResult.error ? ` · ${testResult.error}` : ""}
              </p>
            </div>
          )}

          <p className="mt-4 text-2xs leading-relaxed text-ink-muted">
            Configure keys only in the backend environment. The browser never receives provider keys. AI can explain and summarise stored evidence; deterministic templates verify vulnerabilities and rules compute the release decision.
          </p>
        </section>

        <section className="workspace-panel p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="micro-label">AI workflows</h2>
            <ShieldCheck size={16} className="text-accent" aria-hidden />
          </div>
          <ul className="mt-4 space-y-3 text-xs leading-relaxed text-ink-muted">
            <li><span className="text-ink">Planning:</span> AI may propose tests; invalid endpoints and templates are filtered before execution.</li>
            <li><span className="text-ink">Finding explanation:</span> AI Analyst answers from stored run context and labels fallback answers honestly.</li>
            <li><span className="text-ink">Release risk:</span> “Ask AI why” explains deterministic decisions without changing them.</li>
            <li><span className="text-ink">Reports:</span> report interpretation uses stored findings, coverage, attack paths, and retest data.</li>
          </ul>
          <div className="mt-5 border-t border-hairline pt-4">
            <h3 className="micro-label">Assessment limits</h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-muted">
              <li>Only authorised, allowlisted targets should be scanned.</li>
              <li>Tests are non-destructive and bounded; attack paths are inferred from stored evidence, not live exploitation.</li>
              <li>Evidence is masked before storage. Secrets and authorization headers are not shown in reports.</li>
              <li>Controls marked not tested are not proof of compliance.</li>
            </ul>
          </div>
        </section>

        <section className="workspace-panel p-5 lg:col-span-2">
          <h2 className="micro-label">Supported deterministic tests</h2>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {TEST_CATALOG.map((test) => (
              <div key={test.id} className="border border-hairline bg-surface-1 p-3">
                <p className="font-mono text-[10px] uppercase tracking-wide text-accent">{test.id}</p>
                <p className="mt-1 text-xs font-medium text-ink">{test.name}</p>
                <p className="mt-1 text-2xs leading-relaxed text-ink-muted">{test.expected}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
