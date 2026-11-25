/**
 * Retest comparison (spec item 21). Pure and deterministic. Findings are
 * matched on the stable testId + endpoint pair. A baseline failure counts as
 * "resolved" only when the SAME test passed in the candidate run — absence
 * alone is never proof of a fix.
 */
import type { Comparison, ComparisonEntry, Finding, Resolution } from "@/types";

export const keyOf = (f: Finding): string => `${f.testId}|${f.endpoint}`;

/**
 * @param prior results of the scan the baseline itself was compared against
 *              (baseline.linkedScanId), used to tell "reopened" from "new".
 */
export function buildComparison(
  baselineScanId: string,
  baseline: readonly Finding[],
  candidateScanId: string,
  candidate: readonly Finding[],
  prior: readonly Finding[] = [],
): Comparison {
  const byKeyB = new Map(baseline.map((f) => [keyOf(f), f] as const));
  const byKeyC = new Map(candidate.map((f) => [keyOf(f), f] as const));
  const priorFailed = new Set(prior.filter((f) => f.status === "failed").map(keyOf));

  const entries: ComparisonEntry[] = [];
  for (const b of baseline.filter((f) => f.status === "failed")) {
    const c = byKeyC.get(keyOf(b)) ?? null;
    let resolution: Resolution;
    if (c?.status === "failed") resolution = "persistent";
    else if (c?.status === "passed") resolution = "resolved";
    else resolution = "not_retested";
    entries.push({ resolution, baseline: b, candidate: c?.status === "failed" ? c : null });
  }
  for (const c of candidate.filter((f) => f.status === "failed")) {
    const b = byKeyB.get(keyOf(c));
    if (b?.status === "failed") continue; // already paired above
    entries.push({ resolution: priorFailed.has(keyOf(c)) ? "reopened" : "new", baseline: null, candidate: c });
  }

  const keys = [...new Set([...byKeyB.keys(), ...byKeyC.keys()])];
  const tests = keys.map((key) => {
    const b = byKeyB.get(key) ?? null;
    const c = byKeyC.get(key) ?? null;
    const ref = b ?? c!;
    return { testId: ref.testId, endpoint: ref.endpoint, control: ref.control, baseline: b, candidate: c };
  });

  return { baselineScanId, candidateScanId, findings: entries, tests };
}

export function countResolutions(entries: readonly ComparisonEntry[]): Record<Resolution, number> {
  const counts: Record<Resolution, number> = { resolved: 0, persistent: 0, new: 0, reopened: 0, not_retested: 0 };
  for (const e of entries) counts[e.resolution]++;
  return counts;
}
