/**
 * Scan history (spec item 10): searchable, sortable table with scan ID,
 * target, version, profile, start/end, duration, status, finding counts
 * and decision. Filters by date, project and status.
 */
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Play } from "lucide-react";
import { isDemoMode } from "@/services";
import { useScans, useDecisions } from "@/hooks/use-scans";
import { CommandStrip, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/table";
import { ScanStatusChip, GateBadge } from "@/components/ui/display";
import { DemoTag, SyntheticTag } from "@/components/ui/feedback";
import { Segmented } from "@/components/ui/form";
import { useUrlParam } from "@/hooks/use-url-state";
import { formatDateTime, formatDuration } from "@/utils/format";
import type { Scan, ScanStatus } from "@/types";

const STATUS_OPTIONS: { value: ScanStatus; label: string }[] = [
  { value: "completed", label: "Completed" },
  { value: "running", label: "Running" },
  { value: "queued", label: "Queued" },
  { value: "failed", label: "Failed" },
  { value: "cancelled", label: "Cancelled" },
];

export default function ScanHistoryPage() {
  const demo = isDemoMode();
  const navigate = useNavigate();
  const scansQuery = useScans();
  const scans = scansQuery.data ?? [];
  const [statusFilter, setStatusFilter] = useUrlParam("status");

  const filtered = statusFilter ? scans.filter((s) => s.status === statusFilter) : scans;
  const completedIds = scans.filter((s) => s.status === "completed").map((s) => s.id);
  const { loaded: decisions } = useDecisions(completedIds);

  const columns: Column<Scan>[] = [
    { key: "id", header: "Scan ID", render: (s) => <span className="font-mono text-2xs text-accent">{s.id}</span>, sortValue: (s) => s.id },
    { key: "version", header: "Release", render: (s) => <span className="text-xs">{s.releaseVersion ?? "—"}</span>, sortValue: (s) => s.releaseVersion ?? "" },
    { key: "profile", header: "Profile", render: (s) => <span className="font-mono text-2xs text-ink-muted uppercase">{s.profile ?? "—"}</span> },
    { key: "status", header: "Status", render: (s) => <ScanStatusChip status={s.status} /> },
    { key: "decision", header: "Decision", render: (s) => { const d = decisions[s.id]; return d ? <GateBadge state={d.result} /> : <span className="text-2xs text-ink-muted">—</span>; } },
    { key: "started", header: "Started", render: (s) => <span className="font-mono text-2xs text-ink-muted tnum">{formatDateTime(s.startedAt)}</span>, sortValue: (s) => s.startedAt ?? "", align: "right" },
    { key: "duration", header: "Duration", render: (s) => <span className="font-mono text-2xs text-ink-muted tnum">{formatDuration(s.durationMs)}</span>, sortValue: (s) => s.durationMs ?? 0, align: "right" },
  ];

  return (
    <div className="flex flex-col">
      <PageHeader
        index="10 / Scans"
        title="Scan history"
        description="Every authorised scan with status, decision and duration."
        tag={demo ? <DemoTag /> : undefined}
        actions={
          <>
            <Button variant="primary" magnetic onClick={() => navigate("/app/scans/new")}>
              <Play size={13} aria-hidden /> New scan
            </Button>
          </>
        }
      />
      <CommandStrip items={[
        { label: "Total scans", value: scans.length, detail: "Authorised assessments recorded", tone: "accent" },
        { label: "Completed", value: completedIds.length, detail: "With deterministic decisions", tone: "success" },
        { label: "Running", value: scans.filter((s) => s.status === "running").length, detail: "Currently executing", tone: "medium" },
        { label: "Visible", value: filtered.length, detail: statusFilter ? `Filtered by ${statusFilter}` : "No status filter", tone: "muted" },
      ]} />
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ type: "spring" as const, stiffness: 350, damping: 25 }}
        className="product-panel mx-8 my-4 flex flex-wrap items-center gap-3 rounded-2xl p-4"
      >
        <Segmented
          options={STATUS_OPTIONS}
          value={statusFilter as ScanStatus | null}
          onChange={(v) => setStatusFilter(v ?? "")}
          counts={Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, scans.filter((s) => s.status === o.value).length])) as Record<ScanStatus, number>}
          ariaLabel="Filter by scan status"
        />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ type: "spring" as const, stiffness: 300, damping: 26, delay: 0.08 }}
        className="product-panel mx-8 mb-8 rounded-2xl overflow-hidden p-2"
      >
        <DataTable
          data={filtered}
          columns={columns}
          rowKey={(s) => s.id}
          onRowClick={(s) => navigate(s.status === "completed" ? `/app/release-gate?scan=${s.id}` : `/app/scans/${s.id}`)}
          loading={scansQuery.isLoading}
          error={scansQuery.error}
          retry={() => scansQuery.refetch()}
          errorContext="scan list"
          emptyTitle="No scans recorded"
          emptyDetail="Run your first authorised scan from Projects."
          urlKey="scans"
          defaultSort={{ key: "started", dir: "desc" }}
          ariaLabel="Scan history"
          pageSize={15}
        />
      </motion.div>
      {demo && <div className="px-8 py-4"><SyntheticTag /></div>}
    </div>
  );
}
