/**
 * Live scan monitor (spec item 09): scan ID, target, release, elapsed time,
 * backend-sourced progress, per-module status, live redacted logs, finding
 * counts, states, error reason, retry, cancel, and view results.
 * Never fabricates progress: if progress is unknown, shows indeterminate.
 */
import { useEffect, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Ban, ChevronRight, Eye, LoaderCircle,
} from "lucide-react";
import { api, isDemoMode, QUERY_KEYS } from "@/services";
import { useScan, useScanFindings, useScanLogs, isActive, isFinished } from "@/hooks/use-scans";
import { Breadcrumbs, CommandStrip, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { ScanStatusChip, Elapsed, SeverityChip } from "@/components/ui/display";
import { ProgressBar, ErrorPanel, Skeleton, DemoTag, SyntheticTag } from "@/components/ui/feedback";
import { cn } from "@/utils/cn";
import { formatDateTime } from "@/utils/format";
import type { ModuleProgress } from "@/types";

function ModuleRow({ m }: { m: ModuleProgress }) {
  const color = m.status === "completed" ? "text-success" : m.status === "failed" ? "text-critical" : m.status === "running" ? "text-accent" : "text-ink-muted";
  return (
    <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-2 last:border-b-0">
      <span className="font-mono text-2xs uppercase tracking-[0.08em] text-ink">{m.module}</span>
      <div className="flex items-center gap-2">
        {m.testsDone != null && m.testsTotal != null && (
          <span className="font-mono text-[10px] text-ink-muted tnum">{m.testsDone}/{m.testsTotal}</span>
        )}
        <span className={cn("font-mono text-2xs uppercase", color)}>
          {m.status === "running" && <LoaderCircle size={11} className="mr-1 inline animate-spin" aria-hidden />}
          {m.status}
        </span>
      </div>
    </div>
  );
}

function LogPanel({ logs, running }: { logs: string[]; running: boolean }) {
  const ref = useRef<HTMLPreElement>(null);
  const autoScroll = useRef(true);

  useEffect(() => {
    if (autoScroll.current && ref.current) {
      ref.current.scrollTop = ref.current.scrollHeight;
    }
  }, [logs.length]);

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between px-4 py-2">
        <span className="micro-label">Engine logs (redacted)</span>
        <button
          type="button"
          onClick={() => { autoScroll.current = !autoScroll.current; }}
          className="text-2xs text-ink-muted hover:text-ink"
        >
          {autoScroll.current ? "Pause auto-scroll" : "Resume auto-scroll"}
        </button>
      </div>
      <pre
        ref={ref}
        onScroll={() => {
          if (!ref.current) return;
          const { scrollTop, scrollHeight, clientHeight } = ref.current;
          autoScroll.current = scrollHeight - scrollTop - clientHeight < 32;
        }}
        className="max-h-80 overflow-y-auto border-t border-hairline bg-canvas px-4 py-3 font-mono text-2xs leading-relaxed text-ink-muted"
        aria-label="Engine log output"
      >
        {logs.length === 0 ? (running ? "Waiting for engine output…" : "No logs available.") : logs.join("\n")}
        {running && <span className="inline-block animate-pulse text-accent">▌</span>}
      </pre>
    </div>
  );
}

export default function ScanMonitorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const demo = isDemoMode();
  const queryClient = useQueryClient();

  const scanQuery = useScan(id ?? null);
  const scan = scanQuery.data;
  const running = isActive(scan);
  const finished = isFinished(scan);
  const findingsQuery = useScanFindings(id ?? null, running);
  const logsQuery = useScanLogs(id ?? null, running);
  const findings = findingsQuery.data ?? [];
  const logs = logsQuery.data ?? [];
  const failedCount = findings.filter((f) => f.status === "failed").length;

  const cancelMutation = useMutation({
    mutationFn: () => api.cancelScan(id!),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: QUERY_KEYS.scan(id!) }); toast.success("Scan cancelled"); },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to cancel"),
  });

  if (!id) return <ErrorPanel error={new Error("No scan ID")} context="scan monitor" />;

  return (
    <div className="flex flex-col">
      <Breadcrumbs items={[{ label: "Scans", to: "/app/scans" }, { label: id }]} />
      <PageHeader
        index="09 / Monitor"
        title={`Scan ${id}`}
        description={scan ? `${scan.profile ?? "unknown"} profile · ${scan.releaseVersion ?? "no release"} · ${scan.baseUrl ?? "target"}` : "Loading…"}
        tag={demo ? <DemoTag /> : undefined}
        actions={
          <>
            {running && (
              <Button variant="danger" size="sm" onClick={() => cancelMutation.mutate()} loading={cancelMutation.isPending}>
                <Ban size={13} aria-hidden /> Cancel
              </Button>
            )}
            {finished && scan?.status === "completed" && (
              <Button variant="primary" onClick={() => navigate(`/app/release-gate?scan=${id}`)}>
                <Eye size={13} aria-hidden /> View results
              </Button>
            )}
          </>
        }
      />

      <CommandStrip items={[
        { label: "Scan state", value: scan?.status?.toUpperCase() ?? "LOADING", detail: running ? "Backend progress is polling" : finished ? "Run has reached a terminal state" : "Awaiting backend state", tone: running ? "accent" : finished ? "success" : "muted" },
        { label: "Findings so far", value: findings.length, detail: `${failedCount} failed checks recorded`, tone: failedCount > 0 ? "critical" : "success" },
        { label: "Log lines", value: logs.length, detail: "Redacted engine log stream", tone: "muted" },
        { label: "Target", value: scan?.baseUrl ?? "—", detail: scan ? `Scan ${scan.id}` : "No scan loaded", tone: "accent" },
      ]} />
      {scanQuery.isLoading ? (
        <div className="p-8"><Skeleton className="h-60" /></div>
      ) : scanQuery.isError ? (
        <div className="p-8"><ErrorPanel error={scanQuery.error} retry={() => scanQuery.refetch()} context="scan" /></div>
      ) : scan ? (
        <>
          {/* Status strip */}
          <section className="grid grid-cols-2 border-b border-hairline md:grid-cols-4" aria-label="Scan status">
            <div className="flex flex-col gap-1 border-r border-hairline px-6 py-4">
              <span className="micro-label">Status</span>
              <ScanStatusChip status={scan.status} />
            </div>
            <div className="flex flex-col gap-1 border-r border-hairline px-6 py-4">
              <span className="micro-label">Elapsed</span>
              <Elapsed from={scan.startedAt} running={running} />
            </div>
            <div className="flex flex-col gap-1 border-r border-hairline px-6 py-4">
              <span className="micro-label">Findings</span>
              <span className="font-display text-2xl font-bold tnum text-ink">{findings.length}</span>
              {failedCount > 0 && <span className="text-[10px] text-critical tnum">{failedCount} failed</span>}
            </div>
            <div className="flex flex-col gap-1 px-6 py-4">
              <span className="micro-label">Started</span>
              <span className="font-mono text-2xs text-ink-muted tnum">{formatDateTime(scan.startedAt)}</span>
            </div>
          </section>

          {/* Progress */}
          <section className="border-b border-hairline px-6 py-4" aria-label="Scan progress">
            <ProgressBar percent={scan.progress?.percent ?? null} label={scan.progress?.note ?? (running ? "Awaiting backend progress…" : scan.status)} />
          </section>

          {/* Per-module status */}
          {scan.progress?.modules && scan.progress.modules.length > 0 && (
            <section className="border-b border-hairline" aria-label="Module progress">
              {scan.progress.modules.map((m) => <ModuleRow key={m.module} m={m} />)}
            </section>
          )}

          {/* Error reason */}
          {scan.errorReason && (
            <div className="px-6 py-4">
              <ErrorPanel error={new Error(scan.errorReason)} context="scan execution" retry={scan.status === "failed" ? () => navigate("/app/scans/new") : undefined} />
            </div>
          )}

          {/* Live logs */}
          <LogPanel logs={logs} running={running} />

          {/* Quick findings preview */}
          {findings.length > 0 && (
            <section className="border-t border-hairline px-6 py-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="micro-label">Latest findings</span>
                {finished && (
                  <Link to={`/app/findings?scan=${id}`} className="inline-flex items-center gap-1 text-2xs text-accent hover:underline">
                    Vulnerability centre <ChevronRight size={11} aria-hidden />
                  </Link>
                )}
              </div>
              <ul className="flex flex-col">
                {findings.filter((f) => f.status === "failed").slice(0, 5).map((f) => (
                  <li key={f.id} className="flex items-center gap-3 border-b border-hairline px-2 py-2 last:border-b-0">
                    <span className="font-mono text-2xs text-ink-muted">{f.id}</span>
                    <SeverityChip severity={f.severity} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-xs text-ink">{f.title}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {demo && <div className="px-6 py-4"><SyntheticTag /></div>}
        </>
      ) : null}
    </div>
  );
}
