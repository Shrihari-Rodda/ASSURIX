/**
 * Vulnerability centre (spec items 11 & 12) + AI Security Analyst (item 19).
 * Search, multi-facet filtering (severity, OWASP, status, release),
 * sortable DataTable, finding details drawer with forensic evidence links,
 * and AI Security Analyst drawer with grounded, template-fallback citations.
 */
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Bot, Download, FileSearch, RefreshCw, Send, Sparkles
} from "lucide-react";
import { toast } from "sonner";
import { api, isDemoMode } from "@/services";
import { useScans, useFindingsForScans } from "@/hooks/use-scans";
import { PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/table";
import { SeverityChip, StatusChip } from "@/components/ui/display";
import { Segmented, Input, Select } from "@/components/ui/form";
import { Drawer } from "@/components/ui/overlay";
import { CopyButton, DemoTag, Notice, AiTag } from "@/components/ui/feedback";
import { CONTROL_BY_ID } from "@/data/catalog";
import { useUrlParam } from "@/hooks/use-url-state";
import { downloadText } from "@/utils/download";
import { cn } from "@/utils/cn";
import type { ChatMessage, Finding, Severity } from "@/types";

const SEVERITY_OPTIONS: { value: Severity; label: string; tone: string }[] = [
  { value: "Critical", label: "Critical", tone: "text-critical" },
  { value: "High", label: "High", tone: "text-high" },
  { value: "Medium", label: "Medium", tone: "text-medium" },
  { value: "Low", label: "Low", tone: "text-low" },
  { value: "Info", label: "Info", tone: "text-ink-muted" },
];

function AiAnalystDrawer({
  open,
  onOpenChange,
  finding,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  finding: Finding | null;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const send = async (text: string) => {
    if (!text.trim() || loading || !finding) return;
    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}`,
      role: "user",
      content: text,
      createdAt: new Date().toISOString(),
      aiGenerated: false,
      citedFindingIds: [],
      templateFallback: false,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const resp = await api.chat(text, { scanId: finding.runId, findingId: finding.id }, [...messages, userMsg]);
      const assistantMsg: ChatMessage = {
        id: `ast_${Date.now()}`,
        role: "assistant",
        content: resp.content,
        createdAt: new Date().toISOString(),
        aiGenerated: true,
        citedFindingIds: resp.citedFindingIds,
        templateFallback: resp.templateFallback,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errorMsg: ChatMessage = {
        id: `err_${Date.now()}`,
        role: "assistant",
        content: err instanceof Error ? `Failed: ${err.message}` : "Unable to reach analyst.",
        createdAt: new Date().toISOString(),
        aiGenerated: false,
        citedFindingIds: [],
        templateFallback: true,
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  const suggestions = [
    `Explain the root cause of ${finding?.id}`,
    `How to remediate this on ${finding?.endpoint}?`,
    `What is the business impact?`,
  ];

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title={
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-ai" />
          <span>AI Security Analyst</span>
        </div>
      }
      subtitle={finding ? `Context: ${finding.id} · ${finding.title}` : undefined}
      width="max-w-lg"
    >
      <div className="flex h-full flex-col p-4">
        <Notice tone="info" className="mb-4">
          <p className="font-semibold text-ink">Assistive Security Intelligence</p>
          <p className="mt-0.5 text-ink-muted">
            The AI analyst cannot create findings, alter severities, or override release decisions. All technical determinations originate strictly from authoritative backend rules.
          </p>
        </Notice>

        <div className="flex-1 overflow-y-auto space-y-3 pb-4">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Bot size={28} className="text-ai opacity-70 mb-2" />
              <p className="text-xs text-ink">Ask questions about this finding</p>
              <p className="mt-1 text-2xs text-ink-muted">Defensive guidance, impact analysis, or verification procedures.</p>
              <div className="mt-4 flex flex-col gap-1.5 w-full">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="rounded-[3px] border border-hairline bg-surface-1 px-3 py-2 text-left text-2xs text-ink hover:border-ai/40 hover:bg-surface-2 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  "rounded-[4px] p-3 text-xs leading-relaxed",
                  m.role === "user" ? "bg-surface-2 ml-6 text-ink" : "bg-surface-1 border border-hairline mr-6 text-ink-muted"
                )}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase text-ink-muted">{m.role}</span>
                  {m.aiGenerated && <AiTag label={m.templateFallback ? "Assurix Knowledge Engine" : "AI model"} />}
                </div>
                <p className="whitespace-pre-wrap text-ink">{m.content}</p>
                {m.citedFindingIds.length > 0 && (
                  <div className="mt-2 flex items-center gap-1 border-t border-hairline pt-1 text-[10px] font-mono text-accent">
                    <span>Cited findings:</span>
                    {m.citedFindingIds.map((cid) => (
                      <span key={cid} className="underline">{cid}</span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
          {loading && (
            <div className="flex items-center gap-2 p-3 text-2xs text-ink-muted">
              <Sparkles size={12} className="animate-spin text-ai" /> Analyzing finding context…
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => { e.preventDefault(); send(input); }}
          className="mt-auto flex items-center gap-2 border-t border-hairline pt-3"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about this vulnerability…"
            disabled={loading}
            className="flex-1 text-xs"
          />
          <Button variant="ai" type="submit" disabled={!input.trim() || loading} iconOnly>
            <Send size={13} />
          </Button>
        </form>
      </div>
    </Drawer>
  );
}

export default function FindingsPage() {
  const [params, setParams] = useSearchParams();
  const demo = isDemoMode();

  const [severityFilter, setSeverityFilter] = useUrlParam("severity");
  const [statusFilter] = useUrlParam("status");
  const [scanFilter, setScanFilter] = useUrlParam("scan");
  const [search, setSearch] = useUrlParam("q");

  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(params.get("finding") ?? null);
  const [analystOpen, setAnalystOpen] = useState(false);

  const scansQuery = useScans();
  const scans = scansQuery.data ?? [];
  const scanIds = scans.map((s) => s.id);

  const { findings, loading, error } = useFindingsForScans(scanIds);

  const selectedFinding = useMemo(() => {
    return findings.find((f) => f.id === selectedFindingId) ?? null;
  }, [findings, selectedFindingId]);

  const filtered = useMemo(() => {
    return findings.filter((f) => {
      if (severityFilter && f.severity !== severityFilter) return false;
      if (statusFilter && f.status !== statusFilter) return false;
      if (scanFilter && f.runId !== scanFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        return (
          f.title.toLowerCase().includes(q) ||
          f.id.toLowerCase().includes(q) ||
          f.endpoint.toLowerCase().includes(q) ||
          f.control.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [findings, severityFilter, statusFilter, scanFilter, search]);

  const counts = useMemo(() => {
    const c: Record<Severity, number> = { Critical: 0, High: 0, Medium: 0, Low: 0, Info: 0 };
    for (const f of findings) {
      if (f.status === "failed") c[f.severity] = (c[f.severity] || 0) + 1;
    }
    return c;
  }, [findings]);

  const columns: Column<Finding>[] = [
    {
      key: "id",
      header: "ID",
      render: (f) => <span className="font-mono text-2xs text-accent">{f.id}</span>,
      sortValue: (f) => f.id,
    },
    {
      key: "severity",
      header: "Severity",
      render: (f) => <SeverityChip severity={f.severity} size="sm" />,
      sortValue: (f) => f.severity,
    },
    {
      key: "title",
      header: "Finding title & control",
      render: (f) => (
        <div className="flex flex-col max-w-md">
          <span className="truncate text-xs font-medium text-ink">{f.title}</span>
          <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-ink-muted">
            <span>{f.control}</span>
            {f.controlSecondary && <span>/ {f.controlSecondary}</span>}
            <span>·</span>
            <span>{f.testId}</span>
          </div>
        </div>
      ),
      sortValue: (f) => f.title,
    },
    {
      key: "endpoint",
      header: "Endpoint",
      render: (f) => <span className="font-mono text-2xs text-ink-muted">{f.endpoint}</span>,
      sortValue: (f) => f.endpoint,
    },
    {
      key: "confidence",
      header: "Confidence",
      render: (f) => (
        <span className="font-mono text-[10px] uppercase tracking-wide text-ink-muted">
          {f.confidence}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (f) => <StatusChip status={f.status} size="sm" />,
      sortValue: (f) => f.status,
    },
    {
      key: "scan",
      header: "Scan",
      render: (f) => <span className="font-mono text-2xs text-ink-muted">{f.runId}</span>,
    },
  ];

  const handleExport = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(filtered, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `assurix-findings-${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    toast.success(`Exported ${filtered.length} findings to JSON.`);
  };

  const handleExportCsv = () => {
    const headers = ["ID", "Severity", "Status", "Title", "Control", "Endpoint", "Confidence"];
    const rows = filtered.map((f) => [
      f.id,
      f.severity,
      f.status,
      `"${f.title.replace(/"/g, '""')}"`,
      f.control,
      f.endpoint,
      f.confidence,
    ]);
    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    downloadText(`assurix-findings-${new Date().toISOString().slice(0, 10)}.csv`, csvContent, "text/csv;charset=utf-8");
    toast.success(`Exported ${filtered.length} findings to CSV.`);
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        index="11 / Intelligence"
        title="Vulnerability centre"
        description="Comprehensive repository of verified findings mapped to OWASP Web 2025 and API 2023."
        tag={demo ? <DemoTag /> : undefined}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={handleExportCsv} disabled={filtered.length === 0}>
              <Download size={13} /> Export CSV
            </Button>
            <Button variant="secondary" onClick={handleExport} disabled={filtered.length === 0}>
              <Download size={13} /> Export JSON
            </Button>
          </div>
        }
      />

      {/* Filter and search bar */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ type: "spring" as const, stiffness: 350, damping: 25 }}
        className="glass-card mx-8 my-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4"
      >
        <div className="flex flex-wrap items-center gap-3">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, ID, endpoint…"
            className="w-64"
          />
          <Segmented
            options={SEVERITY_OPTIONS}
            value={severityFilter as Severity | null}
            onChange={(v) => setSeverityFilter(v ?? "")}
            counts={counts}
            ariaLabel="Filter by severity"
          />
        </div>

        {scanIds.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-2xs text-ink-muted">Scan:</span>
            <Select
              value={scanFilter || null}
              onValueChange={(v) => setScanFilter(v)}
              options={[{ value: "", label: "All scans" }, ...scanIds.map((id) => ({ value: id, label: id }))]}
              className="w-36"
              ariaLabel="Filter by scan"
            />
          </div>
        )}
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ type: "spring" as const, stiffness: 300, damping: 26, delay: 0.08 }}
        className="glass-card mx-8 mb-8 rounded-2xl overflow-hidden p-2"
      >
        <DataTable
          data={filtered}
          columns={columns}
          rowKey={(f) => `${f.runId}-${f.id}`}
          onRowClick={(f) => {
            setSelectedFindingId(f.id);
            const next = new URLSearchParams(params);
            next.set("finding", f.id);
            setParams(next);
          }}
          loading={loading}
          error={error}
          emptyTitle="No findings match your criteria"
          emptyDetail="Try clearing severity or text filters."
          urlKey="vulnerabilities"
          ariaLabel="Vulnerabilities table"
          pageSize={15}
        />
      </motion.div>

      {/* Finding details drawer (item 12) */}
      <Drawer
        open={!!selectedFinding}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedFindingId(null);
            const next = new URLSearchParams(params);
            next.delete("finding");
            setParams(next);
          }
        }}
        title={
          selectedFinding ? (
            <div className="flex items-center gap-2">
              <span>{selectedFinding.id}</span>
              <SeverityChip severity={selectedFinding.severity} size="sm" />
            </div>
          ) : ""
        }
        subtitle={selectedFinding?.title}
        width="max-w-2xl"
        footer={
          selectedFinding ? (
            <div className="flex w-full items-center justify-between">
              <Button variant="ai" onClick={() => setAnalystOpen(true)}>
                <Sparkles size={13} /> Ask AI Analyst
              </Button>
              <div className="flex items-center gap-2">
                <Link to={`/app/evidence?scan=${selectedFinding.runId}&finding=${selectedFinding.id}`}>
                  <Button variant="secondary">
                    <FileSearch size={13} /> Inspect Evidence
                  </Button>
                </Link>
                <Link to={`/app/retest?baseline=${selectedFinding.runId}`}>
                  <Button variant="primary">
                    <RefreshCw size={13} /> Retest
                  </Button>
                </Link>
              </div>
            </div>
          ) : null
        }
      >
        {selectedFinding && (
          <div className="flex flex-col gap-6 p-6">
            <div className="grid grid-cols-2 gap-4 rounded-[4px] border border-hairline bg-surface-1 p-4 text-xs">
              <div>
                <span className="micro-label">OWASP Control</span>
                <p className="mt-1 font-mono text-ink">
                  {selectedFinding.control} ({CONTROL_BY_ID[selectedFinding.control]?.name ?? "Unknown"})
                </p>
                {selectedFinding.controlSecondary && (
                  <p className="mt-0.5 font-mono text-2xs text-ink-muted">
                    Secondary: {selectedFinding.controlSecondary}
                  </p>
                )}
              </div>
              <div>
                <span className="micro-label">Affected Endpoint</span>
                <p className="mt-1 font-mono text-ink truncate">{selectedFinding.endpoint}</p>
                {selectedFinding.paymentEndpoint && (
                  <span className="mt-1 inline-flex rounded bg-critical/20 px-1.5 py-0.5 font-mono text-[9px] uppercase text-critical">
                    Payment Path
                  </span>
                )}
              </div>
              <div>
                <span className="micro-label">Detection Test ID</span>
                <p className="mt-1 font-mono text-ink">{selectedFinding.testId}</p>
              </div>
              <div>
                <span className="micro-label">Confidence</span>
                <p className="mt-1 font-mono uppercase text-ink">{selectedFinding.confidence}</p>
              </div>
            </div>

            <div>
              <h4 className="micro-label mb-2">Technical Description & Observed Behaviour</h4>
              <p className="rounded-[4px] border border-hairline bg-surface-2 p-3 text-xs leading-relaxed text-ink">
                Observed: {selectedFinding.observedSummary}. Expected: {selectedFinding.expectedBehaviour}
              </p>
            </div>

            <div>
              <h4 className="micro-label mb-2">Business & Regulatory Impact</h4>
              <p className="text-xs leading-relaxed text-ink-muted">
                {selectedFinding.businessImpact}
              </p>
            </div>

            <div>
              <h4 className="micro-label mb-2">Remediation Guidance</h4>
              <div className="rounded-[4px] border border-accent/20 bg-accent/5 p-3 text-xs leading-relaxed text-ink">
                {selectedFinding.remediation}
              </div>
            </div>

            {selectedFinding.request && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="micro-label">Captured Request (Redacted)</h4>
                  <CopyButton value={JSON.stringify(selectedFinding.request, null, 2)} label="Copy" />
                </div>
                <pre className="max-h-48 overflow-y-auto rounded-[4px] border border-hairline bg-canvas p-3 font-mono text-2xs text-ink-muted">
                  {`${selectedFinding.request.method} ${selectedFinding.request.url}\n`}
                  {Object.entries(selectedFinding.request.headers).map(([k, v]) => `${k}: ${v}`).join("\n")}
                  {selectedFinding.request.body ? `\n\n${selectedFinding.request.body}` : ""}
                </pre>
              </div>
            )}

            {selectedFinding.response && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="micro-label">Captured Response (Redacted)</h4>
                  <CopyButton value={JSON.stringify(selectedFinding.response, null, 2)} label="Copy" />
                </div>
                <pre className="max-h-48 overflow-y-auto rounded-[4px] border border-hairline bg-canvas p-3 font-mono text-2xs text-ink-muted">
                  {`HTTP/1.1 ${selectedFinding.response.status} ${selectedFinding.response.statusText}\n`}
                  {Object.entries(selectedFinding.response.headers).map(([k, v]) => `${k}: ${v}`).join("\n")}
                  {selectedFinding.response.body ? `\n\n${selectedFinding.response.body}` : ""}
                </pre>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* AI Analyst drawer */}
      <AiAnalystDrawer
        open={analystOpen}
        onOpenChange={setAnalystOpen}
        finding={selectedFinding}
      />
    </div>
  );
}
