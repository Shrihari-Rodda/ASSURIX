/**
 * Pure, deterministic derivations shared by the demo service and the real
 * backend client. Nothing here invents security facts: every value comes
 * from the stored run data or the fixed template catalog.
 */
import { CONTROL_CATALOG, PAYMENT_PATHS, TEST_BY_ID, WEB_TESTS } from "@/data/catalog";
import { maskRequest, maskResponse, maskText } from "@/utils/mask";
import type {
  ApiEndpoint,
  CoverageCategory,
  CoverageReport,
  CoverageStatus,
  CoverageTestRow,
  Evidence,
  Finding,
  RawFinding,
  Severity,
  SeverityCounts,
  TestCounts,
} from "@/types";

/* ---------------- findings ---------------- */

export function emptySeverityCounts(): SeverityCounts {
  return { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
}

/** Add the display-only derived fields to a frozen-format finding. */
export function deriveFinding(raw: RawFinding): Finding {
  const template = TEST_BY_ID[raw.testId];
  const secondary = template?.controls.find((c) => c !== raw.control) ?? null;
  const hasExchange = raw.request !== null && raw.response !== null;
  return {
    ...raw,
    title: maskText(raw.title),
    remediation: maskText(raw.remediation),
    request: raw.request ? maskRequest(raw.request) : null,
    response: raw.response ? maskResponse(raw.response) : null,
    controlSecondary: secondary,
    templateSeverity: template?.severity ?? raw.severity,
    confidence: hasExchange ? "confirmed" : raw.response ? "medium" : "low",
    source: "engine",
    module: template ? (WEB_TESTS.has(template.id) ? "web" : "api") : null,
    expectedBehaviour: template?.expected ?? "No template contract is recorded for this test.",
    observedSummary: raw.response ? `HTTP ${raw.response.status} ${raw.response.statusText}`.trim() : "No response captured",
    businessImpact: template?.impact ?? "See the finding title.",
    evidenceIds: [],
    paymentEndpoint: PAYMENT_PATHS.some((p) => raw.endpoint.includes(p)),
    aiExplanation: raw.aiExplanation ? maskText(raw.aiExplanation) : undefined,
    aiTriage: raw.aiTriage ? maskText(raw.aiTriage) : undefined,
  };
}

/** Count of FAILED findings per severity. */
export function countSeverity(findings: readonly Finding[]): SeverityCounts {
  const counts = emptySeverityCounts();
  for (const f of findings) if (f.status === "failed") counts[f.severity.toLowerCase() as keyof SeverityCounts]++;
  return counts;
}

export function countTotal(counts: SeverityCounts): number {
  return counts.critical + counts.high + counts.medium + counts.low + counts.info;
}

export function countTests(findings: readonly Finding[]): TestCounts {
  const counts: TestCounts = { executed: 0, passed: 0, failed: 0, errored: 0, skipped: 0 };
  for (const f of findings) {
    if (f.status === "passed") counts.passed++;
    else if (f.status === "failed") counts.failed++;
    else if (f.status === "error") counts.errored++;
    else counts.skipped++;
  }
  counts.executed = counts.passed + counts.failed + counts.errored;
  return counts;
}

export const severityRank: Record<Severity, number> = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };

/** Sort failed-first, then by severity, then newest. */
export function sortFindings(findings: readonly Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) =>
      Number(b.status === "failed") - Number(a.status === "failed") ||
      severityRank[b.severity] - severityRank[a.severity] ||
      Date.parse(b.timestamp) - Date.parse(a.timestamp),
  );
}

/* ---------------- evidence ---------------- */

/** The stored HTTP exchange of a finding, as an evidence record. */
export function httpEvidence(finding: Finding): Evidence | null {
  if (!finding.request && !finding.response) return null;
  return {
    id: `ev-${finding.id}`,
    type: "http_exchange",
    source: finding.testId,
    scanId: finding.runId,
    timestamp: finding.timestamp,
    linkedTestId: finding.testId,
    linkedFindingId: finding.id,
    request: finding.request,
    response: finding.response,
    logText: null,
  };
}

/** "No evidence, no finding": failed findings must carry a stored exchange. */
export function evidenceAudit(findings: readonly Finding[]): { failed: number; withEvidence: number; withoutEvidence: Finding[] } {
  const failed = findings.filter((f) => f.status === "failed");
  const withoutEvidence = failed.filter((f) => !f.request || !f.response);
  return { failed: failed.length, withEvidence: failed.length - withoutEvidence.length, withoutEvidence };
}

/* ---------------- coverage ---------------- */

/**
 * Build the 20-control matrix from test results. Used by the demo service,
 * and by the real client only to fill controls the backend did not report.
 */
export function buildCoverage(scanId: string, findings: readonly Finding[]): CoverageReport {
  const categories: CoverageCategory[] = CONTROL_CATALOG.map((info) => {
    const rows = findings.filter((f) => f.control === info.id || f.controlSecondary === info.id);
    const tests: CoverageTestRow[] = rows.map((f) => ({
      testId: f.testId,
      status: f.status,
      endpoint: f.endpoint,
      severity: f.status === "failed" ? f.severity : undefined,
      findingId: f.id,
    }));
    const failed = rows.filter((r) => r.status === "failed");
    const errored = rows.filter((r) => r.status === "error");
    const passed = rows.some((r) => r.status === "passed");
    const allSkipped = rows.length > 0 && rows.every((r) => r.status === "not_applicable");

    let status: CoverageStatus;
    let reason: string | null = null;
    if (failed.length > 0) {
      status = "failed";
    } else if (errored.length > 0) {
      status = "partial";
      reason = `${errored.length} of ${rows.length} mapped test(s) errored — the control is not fully verified in this scan.`;
    } else if (passed) {
      status = "passed";
    } else if (allSkipped) {
      status = "not_applicable";
      reason = "Every mapped test was not applicable in this scan.";
    } else {
      status = "not_tested";
      reason =
        rows.length > 0
          ? `${rows.length} mapped test(s) did not execute in this scan.`
          : info.scopeNote || "No automated template covers this control in this scan.";
    }
    return {
      control: info.id,
      framework: info.framework,
      name: info.name,
      status,
      tests,
      reason,
      reviewRequired: info.reviewRequired,
    };
  });

  const executed = categories.filter((c) => c.status === "passed" || c.status === "failed" || c.status === "partial").length;
  const failed = categories.filter((c) => c.status === "failed").length;
  const partial = categories.filter((c) => c.status === "partial").length;
  const passedN = categories.filter((c) => c.status === "passed").length;
  const notTested = categories.filter((c) => c.status === "not_tested").length;
  return {
    scanId,
    categories,
    executedCount: executed,
    totalControls: categories.length,
    summary: `${executed} of ${categories.length} controls executed (${passedN} passed, ${failed} failed, ${partial} partial); ${notTested} not tested.`,
  };
}

/** Coverage breakdown for the honest "X of 10 executed · Y mapped only" line. */
export function coverageBreakdown(categories: readonly CoverageCategory[]): { executed: number; mappedOnly: number; outOfScope: number; manualReview: number; total: number } {
  let executed = 0;
  let mappedOnly = 0;
  let outOfScope = 0;
  let manualReview = 0;
  for (const c of categories) {
    if (c.reviewRequired) manualReview++;
    if (c.status === "passed" || c.status === "failed" || c.status === "partial") executed++;
    else if (c.tests.length > 0) mappedOnly++;
    else outOfScope++;
  }
  return { executed, mappedOnly, outOfScope, manualReview, total: categories.length };
}

/* ---------------- inventory ---------------- */

export interface SpecPath {
  method: ApiEndpoint["method"];
  path: string;
  requiresAuth: boolean | null;
  roles: string | null;
}

/** Split "GET /transactions/{id}" into method + path; null when unparseable. */
export function parseEndpoint(endpoint: string): { method: ApiEndpoint["method"]; path: string } | null {
  const match = endpoint.match(/^(GET|POST|PUT|PATCH|DELETE)\s+(\/[^\s,]*)/i);
  if (!match) return null;
  return { method: match[1].toUpperCase() as ApiEndpoint["method"], path: match[2].split("?")[0] };
}

function pathRegex(path: string): RegExp {
  const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\{[^}]+\}/g, "[^/]+");
  return new RegExp(`^${escaped}/?$`);
}

const STATUS_RANK: Record<ApiEndpoint["checkStatus"], number> = { failed: 0, error: 1, passed: 2, not_tested: 3, not_applicable: 4 };

/**
 * Inventory = documented paths from the uploaded OpenAPI document plus every
 * endpoint a test actually observed. Observed routes missing from the spec
 * are the "observed" class (API9). Template paths (/transactions/{id}) match
 * concrete paths (/transactions/1042).
 */
export function buildInventory(specPaths: SpecPath[] | null, findings: readonly Finding[]): ApiEndpoint[] {
  const blank = (method: ApiEndpoint["method"], path: string, documented: boolean): ApiEndpoint => ({
    id: "",
    method,
    path,
    documented,
    requiresAuth: null,
    roles: null,
    schemaValidated: null,
    checkStatus: "not_tested",
    linkedFindingIds: [],
    responseStatus: null,
  });
  const rows: ApiEndpoint[] = [];
  const byKey = new Map<string, ApiEndpoint>();
  for (const sp of specPaths ?? []) {
    const row = { ...blank(sp.method, sp.path, true), requiresAuth: sp.requiresAuth, roles: sp.roles };
    const key = `${sp.method} ${sp.path}`;
    if (!byKey.has(key)) {
      byKey.set(key, row);
      rows.push(row);
    }
  }
  const resolve = (method: string, path: string): ApiEndpoint | undefined =>
    rows.find((r) => r.method === method && pathRegex(r.path).test(path));

  for (const f of findings) {
    const endpoint = parseEndpoint(f.endpoint);
    if (!endpoint) continue;
    let row = resolve(endpoint.method, endpoint.path);
    if (!row) {
      row = blank(endpoint.method, endpoint.path, false);
      byKey.set(`${row.method} ${row.path}`, row);
      rows.push(row);
    }
    row.linkedFindingIds.push(f.id);
    if (f.testId === "mass_assignment") row.schemaValidated = f.status === "passed";
    if (f.response) row.responseStatus = f.response.status;
  }

  return rows.map((row, i) => {
    const statuses = findings.filter((f) => row.linkedFindingIds.includes(f.id)).map((f) => f.status);
    const best = statuses.sort((a, b) => STATUS_RANK[a] - STATUS_RANK[b])[0] ?? "not_tested";
    return { ...row, id: `ep-${i + 1}`, checkStatus: best };
  });
}
