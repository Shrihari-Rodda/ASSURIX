/**
 * OWASP API Security Top 10 2023 Matrix (spec item 14).
 * Covers API1 through API10 with individual checks, evidence links, and coverage status.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ChevronRight, AlertCircle, Download } from "lucide-react";
import { toast } from "sonner";
import { useSelectedScan, useScanCoverage } from "@/hooks/use-scans";
import { CommandStrip, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/display";
import { Skeleton, ErrorPanel, DemoTag, Notice } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { downloadJson } from "@/utils/download";
import { CONTROL_CATALOG } from "@/data/catalog";
import { coverageBreakdown } from "@/services/normalize";
import type { CoverageCategory } from "@/types";

export default function OwaspApiPage() {
  const { scanId, setScanId, scans } = useSelectedScan();
  const coverageQuery = useScanCoverage(scanId);

  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    API1: true,
    API2: true,
    API3: true,
    API5: true,
  });

  const toggle = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const apiControls = CONTROL_CATALOG.filter((c) => c.framework === "api2023");
  const categories: CoverageCategory[] = coverageQuery.data?.categories.filter((c) => c.framework === "api2023") ?? [];

  const breakdown = coverageBreakdown(categories);

  const handleExportMatrix = () => {
    downloadJson(`assurix-owasp-api-2023-${scanId}.json`, {
      scanId,
      framework: "OWASP API Security Top 10 2023",
      exportedAt: new Date().toISOString(),
      breakdown,
      categories,
    });
    toast.success("OWASP API 2023 verification matrix exported.");
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        index="14 / Standards"
        title="OWASP API 2023 matrix"
        description="Evaluation against the OWASP API Security Top 10 (2023) standard."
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
            <Button variant="secondary" size="md" onClick={handleExportMatrix}>
              <Download size={13} /> Export Matrix
            </Button>
          </div>
        }
      />

      <CommandStrip items={[
        { label: "Executed", value: `${breakdown.executed}/${breakdown.total}`, detail: "API controls with executed tests", tone: "accent" },
        { label: "Mapped only", value: breakdown.mappedOnly, detail: "Catalogued, not executed", tone: "muted" },
        { label: "Manual review", value: breakdown.manualReview, detail: "SSRF and third-party API review", tone: "medium" },
        { label: "Out of scope", value: breakdown.outOfScope, detail: "Not claimed as covered", tone: "critical" },
      ]} />
      <div className="px-8 py-6 space-y-4">
        <Notice tone="info">
          <p className="font-medium text-ink">API Authorization & Logic Coverage</p>
          <p className="mt-0.5 text-ink-muted">
            API1 (BOLA) and API5 (BFLA) checks perform dual-token object and role swapping. API3 (Mass Assignment) sends extraneous fields to write operations. Results are corroborated with masked request/response traces.
          </p>
        </Notice>

        {coverageQuery.isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-[4px]" />
            ))}
          </div>
        ) : coverageQuery.isError ? (
          <ErrorPanel error={coverageQuery.error} retry={() => coverageQuery.refetch()} context="OWASP API coverage" />
        ) : (
          <div className="space-y-3">
            {categories.map((cat, idx) => {
              const meta = apiControls.find((c) => c.id === cat.control);
              const isOpen = expanded[cat.control];

              return (
                <motion.div
                  key={cat.control}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ type: "spring" as const, stiffness: 350, damping: 25, delay: (idx % 6) * 0.04 }}
                  className="product-panel transition-all overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggle(cat.control)}
                    className="flex w-full items-center justify-between px-6 py-4 text-left hover:bg-surface-2 transition-colors"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <span className="font-mono text-sm font-bold text-accent">{cat.control}</span>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-semibold text-ink truncate">{cat.name}</span>
                        <span className="text-2xs text-ink-muted truncate">{meta?.description}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <StatusChip status={cat.status} size="sm" />
                      {isOpen ? <ChevronDown size={14} className="text-ink-muted" /> : <ChevronRight size={14} className="text-ink-muted" />}
                    </div>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden border-t border-hairline bg-canvas/40"
                      >
                        <div className="px-6 py-4 space-y-4">
                          {cat.reason && (
                            <p className="text-2xs font-mono text-ink-muted">
                              Scope Note: {cat.reason}
                            </p>
                          )}

                          {cat.reviewRequired && (
                            <div className="flex items-center gap-2 rounded bg-medium/10 border border-medium/30 px-3 py-2 text-2xs text-medium">
                              <AlertCircle size={13} className="shrink-0" />
                              <span>Requires manual verification beyond automated probes (e.g. callback DNS/SSRF listener).</span>
                            </div>
                          )}

                          {cat.tests.length > 0 ? (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left font-mono text-2xs">
                                <thead>
                                  <tr className="border-b border-hairline text-ink-muted">
                                    <th className="py-2 pr-4">Test ID</th>
                                    <th className="py-2 pr-4">Endpoint</th>
                                    <th className="py-2 pr-4">Result</th>
                                    <th className="py-2 pr-4">Linked Finding</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {cat.tests.map((t, idx) => (
                                    <tr key={idx} className="border-b border-hairline/50 last:border-0 text-ink">
                                      <td className="py-2 pr-4 text-accent">{t.testId}</td>
                                      <td className="py-2 pr-4 text-ink-muted">{t.endpoint}</td>
                                      <td className="py-2 pr-4">
                                        <StatusChip status={t.status} size="sm" />
                                      </td>
                                      <td className="py-2 pr-4">
                                        {t.findingId ? (
                                          <Link
                                            to={`/app/findings?finding=${t.findingId}`}
                                            className="text-accent underline hover:text-ink"
                                          >
                                            {t.findingId}
                                          </Link>
                                        ) : (
                                          <span className="text-ink-muted">—</span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <p className="text-2xs text-ink-muted italic">No automated tests configured for this API category in the current scan.</p>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
