/**
 * OWASP Web Top 10 2025 Matrix (spec item 13).
 * A01 to A10 expandable verification matrix.
 * Shows test IDs, execution status, evidence references, and required manual reviews.
 * Adheres strictly to the honest denominator principle: "X of 10 categories executed".
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ChevronRight, AlertCircle, Download } from "lucide-react";
import { toast } from "sonner";
import { useSelectedScan, useScanCoverage } from "@/hooks/use-scans";
import { PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/display";
import { Skeleton, ErrorPanel, DemoTag, Notice } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { AnimatedNumber } from "@/components/ui/animated-counter";
import { downloadJson } from "@/utils/download";
import { CONTROL_CATALOG } from "@/data/catalog";
import { coverageBreakdown } from "@/services/normalize";
import type { CoverageCategory } from "@/types";

export default function OwaspWebPage() {
  const { scanId, setScanId, scans } = useSelectedScan();
  const coverageQuery = useScanCoverage(scanId);

  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    A01: true,
    A02: true,
    A05: true,
  });

  const toggle = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const webControls = CONTROL_CATALOG.filter((c) => c.framework === "web2025");
  const categories: CoverageCategory[] = coverageQuery.data?.categories.filter((c) => c.framework === "web2025") ?? [];

  const breakdown = coverageBreakdown(categories);

  const handleExportMatrix = () => {
    downloadJson(`assurix-owasp-web-2025-${scanId}.json`, {
      scanId,
      framework: "OWASP Web Top 10 2025",
      exportedAt: new Date().toISOString(),
      breakdown,
      categories,
    });
    toast.success("OWASP Web 2025 verification matrix exported.");
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        index="13 / Standards"
        title="OWASP Web 2025 matrix"
        description="Release assurance verification mapped to the OWASP Top 10 Web Application Security Risks (2025)."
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

      {/* Coverage denominator strip */}
      <section className="px-8 py-5 grid grid-cols-2 md:grid-cols-4 gap-4" aria-label="Coverage metrics">
        <div className="glass-card rounded-2xl flex flex-col gap-1.5 p-5 bg-gradient-to-b from-blue-50/70 via-white/80 to-white/95 border-blue-200 dark:border-blue-900/40 shadow-[0_4px_20px_-4px_rgba(59,130,246,0.1),inset_0_1px_0_rgba(255,255,255,0.95)]">
          <span className="micro-label font-bold text-ink-muted">Controls Executed</span>
          <span className="font-display text-3xl font-bold tnum text-ink">
            <AnimatedNumber value={breakdown.executed} /> <span className="text-lg text-ink-muted">/ 10</span>
          </span>
          <span className="text-2xs text-ink-muted">Active templates run</span>
        </div>
        <div className="glass-card rounded-2xl flex flex-col gap-1.5 p-5 bg-gradient-to-b from-sky-50/70 via-white/80 to-white/95 border-sky-200 dark:border-sky-900/40 shadow-[0_4px_20px_-4px_rgba(56,189,248,0.1),inset_0_1px_0_rgba(255,255,255,0.95)]">
          <span className="micro-label font-bold text-ink-muted">Mapped Only</span>
          <span className="font-display text-3xl font-bold tnum text-ink">
            <AnimatedNumber value={breakdown.mappedOnly} /> <span className="text-lg text-ink-muted">/ 10</span>
          </span>
          <span className="text-2xs text-ink-muted">Catalog defined; not executed</span>
        </div>
        <div className="glass-card rounded-2xl flex flex-col gap-1.5 p-5 bg-gradient-to-b from-amber-50/70 via-white/80 to-white/95 border-amber-200 dark:border-amber-900/40 shadow-[0_4px_20px_-4px_rgba(245,158,11,0.1),inset_0_1px_0_rgba(255,255,255,0.95)]">
          <span className="micro-label font-bold text-ink-muted">Manual Review Required</span>
          <span className="font-display text-3xl font-bold tnum text-medium">
            <AnimatedNumber value={breakdown.manualReview} /> <span className="text-lg text-ink-muted">/ 10</span>
          </span>
          <span className="text-2xs text-ink-muted">Outside black-box scope</span>
        </div>
        <div className="glass-card rounded-2xl flex flex-col gap-1.5 p-5 bg-gradient-to-b from-slate-50/70 via-white/80 to-white/95 border-slate-200 dark:border-slate-800 shadow-[0_4px_20px_-4px_rgba(100,116,139,0.1),inset_0_1px_0_rgba(255,255,255,0.95)]">
          <span className="micro-label font-bold text-ink-muted">Out of Scope</span>
          <span className="font-display text-3xl font-bold tnum text-ink-muted">
            <AnimatedNumber value={breakdown.outOfScope} /> <span className="text-lg text-ink-muted">/ 10</span>
          </span>
          <span className="text-2xs text-ink-muted">No engine v1 capability</span>
        </div>
      </section>

      <div className="px-8 py-6 space-y-4">
        <Notice tone="info">
          <p className="font-medium text-ink">Truth Principle in Standards Compliance</p>
          <p className="mt-0.5 text-ink-muted">
            Passing automated tests does not constitute OWASP compliance or formal security certification. Controls such as A03 (Supply Chain) and A04 (Cryptographic Failures) mandate static analysis, architecture inspection, and manual review.
          </p>
        </Notice>

        {coverageQuery.isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-[4px]" />
            ))}
          </div>
        ) : coverageQuery.isError ? (
          <ErrorPanel error={coverageQuery.error} retry={() => coverageQuery.refetch()} context="OWASP Web coverage" />
        ) : (
          <div className="space-y-3">
            {categories.map((cat, idx) => {
              const meta = webControls.find((c) => c.id === cat.control);
              const isOpen = expanded[cat.control];

              return (
                <motion.div
                  key={cat.control}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ type: "spring" as const, stiffness: 350, damping: 25, delay: (idx % 6) * 0.04 }}
                  className="glass-card rounded-2xl transition-all overflow-hidden"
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
                              Scope & Coverage Status: {cat.reason}
                            </p>
                          )}

                          {cat.reviewRequired && (
                            <div className="flex items-center gap-2 rounded bg-medium/10 border border-medium/30 px-3 py-2 text-2xs text-medium">
                              <AlertCircle size={13} className="shrink-0" />
                              <span>This category mandates manual review / SBOM inspection to guarantee coverage.</span>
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
                                    <th className="py-2 pr-4">Finding</th>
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
                            <p className="text-2xs text-ink-muted italic">No automated tests mapped in this scan profile.</p>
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
