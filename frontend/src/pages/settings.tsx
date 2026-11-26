/**
 * Settings & documentation: real backend/AI status plus supported test
 * catalog and operating limits. No placeholder controls.
 */
import { useQuery } from "@tanstack/react-query";
import { api, QUERY_KEYS } from "@/services";
import { PageHeader } from "@/components/ui/page";
import { Notice, Skeleton } from "@/components/ui/feedback";
import { TEST_CATALOG } from "@/data/catalog";

export default function SettingsPage() {
  const health = useQuery({ queryKey: QUERY_KEYS.health, queryFn: () => api.getHealth(), retry: 0 });
  return (
    <div className="flex flex-col">
      <PageHeader
        index="Settings"
        title="Settings & documentation"
        description="Backend connection status, AI availability, supported deterministic tests, and assessment limits."
      />
      <div className="mx-8 my-4 grid gap-4 lg:grid-cols-2">
        <section className="glass-card rounded-2xl p-5">
          <h2 className="micro-label mb-3">Backend status</h2>
          {health.isLoading ? (
            <Skeleton className="h-24" />
          ) : health.isError ? (
            <Notice tone="warn">Backend health could not be reached.</Notice>
          ) : (
            <dl className="space-y-2 text-xs text-ink-muted">
              <div className="flex justify-between gap-4"><dt>Status</dt><dd className="text-ink">{health.data?.status}</dd></div>
              <div className="flex justify-between gap-4"><dt>Version</dt><dd className="text-ink">{health.data?.version ?? "not reported"}</dd></div>
              <div className="flex justify-between gap-4"><dt>AI enabled</dt><dd className="text-ink">{health.data?.aiEnabled === null ? "unknown" : health.data?.aiEnabled ? "yes" : "no"}</dd></div>
              <div className="flex justify-between gap-4"><dt>Source</dt><dd className="text-ink">{health.data?.source}</dd></div>
            </dl>
          )}
          <p className="mt-4 text-2xs leading-relaxed text-ink-muted">
            AI is assistive only. Deterministic templates verify vulnerabilities and rules compute the release decision. Fallback plans are labelled as fallback, never as AI-generated.
          </p>
        </section>

        <section className="glass-card rounded-2xl p-5">
          <h2 className="micro-label mb-3">Assessment limits</h2>
          <ul className="space-y-2 text-xs leading-relaxed text-ink-muted">
            <li>Only authorised, allowlisted targets should be scanned.</li>
            <li>Tests are non-destructive and bounded; attack paths are inferred from stored evidence, not live exploitation.</li>
            <li>Evidence is masked before storage. Secrets and authorization headers are not shown in reports.</li>
            <li>Controls marked not tested are not proof of compliance.</li>
          </ul>
        </section>

        <section className="glass-card rounded-2xl p-5 lg:col-span-2">
          <h2 className="micro-label mb-3">Supported deterministic tests</h2>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {TEST_CATALOG.map((test) => (
              <div key={test.id} className="rounded-xl border border-hairline bg-surface-1 p-3">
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
