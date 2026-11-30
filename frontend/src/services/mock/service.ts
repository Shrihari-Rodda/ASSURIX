/**
 * Explicit DEMO service — implements AssurixApi entirely from SYNTHETIC
 * FIXTURE data and the simulated engine. It never activates on its own:
 * `services/index.ts` selects it only behind the visible DEMO MODE flag.
 *
 * The release decision here comes from the rule mirror in ./rules.ts, never
 * from the AI analyst. The analyst's answers are rule-based mock output —
 * no model is called — and every answer is flagged templateFallback so the
 * UI labels it honestly.
 */
import type {
  ApiEndpoint,
  AttackPathPayload,
  ChatAnswer,
  ChatMessage,
  CoverageReport,
  CreateProjectInput,
  CreateScanInput,
  Evidence,
  Finding,
  HealthStatus,
  NotificationItem,
  PlanAudit,
  PlannedTest,
  PolicyDoc,
  Project,
  ProjectPlanResult,
  Release,
  ReleaseDecision,
  RunSummaryResult,
  Scan,
} from "@/types";
import { ApiError } from "@/types";
import type { AssurixApi, ChatContext, ComparisonResult, ProjectList } from "../contract";
import { buildComparison, countResolutions } from "../compare";
import { makePolicyDoc, parsePolicyJson } from "../policy";
import { buildCoverage, buildInventory, httpEvidence, severityRank } from "../normalize";
import { summariseSpec } from "../openapi";
import { SYNTHETIC_FIXTURE } from "../demo-mode";
import { targetProblem } from "@/utils/target";
import {
  DEMO_PROJECT_ID,
  FIXTURE_SPEC,
  PLAN_AUDIT,
  PLANNED_TESTS,
  RATE_LIMIT_LOG,
} from "./fixtures";
import { cancelSimulatedScan, loadState, startSimulatedScan, type DemoState } from "./engine";

const latency = () => new Promise<void>((resolve) => setTimeout(resolve, 90 + Math.random() * 150));

function requireScan(state: DemoState, id: string): Scan {
  const scan = state.scans.find((s) => s.id === id);
  if (!scan) throw new ApiError(404, "Scan not found", `No scan ${id} exists in stored run data.`);
  return scan;
}

function coverageOf(state: DemoState, id: string): CoverageReport {
  return buildCoverage(id, state.findings[id] ?? []);
}

function decisionOrThrow(state: DemoState, id: string): ReleaseDecision {
  const scan = requireScan(state, id);
  if (scan.status === "queued" || scan.status === "running") {
    throw new ApiError(409, "Scan not completed", `Scan ${id} is ${scan.status}; no decision exists yet.`);
  }
  if (scan.status === "cancelled") throw new ApiError(409, "Scan cancelled", `Scan ${id} was cancelled and has no decision.`);
  if (scan.status === "failed") throw new ApiError(409, "Scan failed", scan.errorReason ?? `Scan ${id} failed and produced no decision.`);
  const decision = state.decisions[id];
  if (!decision) throw new ApiError(571, "Decision unavailable", `No decision is stored for scan ${id}. This is not an approval.`);
  return decision;
}

/* ------------------------------------------------------------------ */
/* Grounded mock analyst                                               */
/* ------------------------------------------------------------------ */

const cite = (text: string): string[] => [...new Set(text.match(/\bF-\d+\b/g) ?? [])];
const answer = (content: string): ChatAnswer => ({ content, citedFindingIds: cite(content), aiGenerated: false, templateFallback: true });
const list = (ids: string[]): string => (ids.length > 0 ? ids.join(", ") : "none");
const word = (r: "approved" | "blocked") => (r === "approved" ? "GO" : "NO-GO");

function grounded(state: DemoState, question: string, context: ChatContext): ChatAnswer {
  const q = question.toLowerCase();
  const completed = state.scans.filter((s) => s.status === "completed");
  const scan = context.scanId ? requireScan(state, context.scanId) : completed[0];

  const noScan: ChatAnswer = answer(
    "I do not have that information in this run: no completed scan is selected. Run a scan, or open one and ask again.",
  );
  if (!scan) return noScan;

  const idMention = question.match(/\bF-\d+\b/i);
  if (idMention) {
    const wanted = idMention[0].toUpperCase();
    const finding = Object.values(state.findings)
      .flat()
      .find((f) => f.id === wanted);
    if (!finding) return answer(`I do not have that information in this run: no finding ${wanted} exists in stored run data.`);
    return answer(
      `${finding.id} — ${finding.title} Severity ${finding.severity}, ${finding.control}${finding.controlSecondary ? ` / ${finding.controlSecondary}` : ""}, test ${finding.testId} on ${finding.endpoint} (scan ${finding.runId}). Observed: ${finding.observedSummary}. Expected: ${finding.expectedBehaviour} ${finding.status === "failed" ? `Remediation: ${finding.remediation}` : ""}`,
    );
  }

  if (/(why|reason|explain).*(block|no.?go|decision|approv|go\b)|(block|no.?go|decision|approv).*(why|reason|explain)|^why\b/.test(q)) {
    if (scan.status !== "completed") {
      return answer(`Scan ${scan.id} is ${scan.status}. No release decision exists for it yet, so there is nothing to explain.`);
    }
    const decision = decisionOrThrow(state, scan.id);
    const failed = (state.findings[scan.id] ?? []).filter((f) => f.status === "failed");
    return answer(
      `${scan.releaseVersion ?? "This release"} is ${word(decision.result)} (scan ${scan.id}, ${decision.policyLabel}). ${decision.reasons.join(" ")}${
        decision.result === "blocked" && failed.length > 0
          ? ` Start with the most severe findings: ${[...failed].sort((a, b) => severityRank[a.severity] - severityRank[b.severity]).slice(0, 3).map((f) => f.id).join(", ")}.`
          : ""
      }`,
    );
  }

  if (/(\bchang|differ|\bnew\b|\bdiff\b|since|last run|previous|\bfix(ed)?\b|retest|compar)/.test(q)) {
    if (!scan.linkedScanId) {
      return answer(`I do not have a comparison for scan ${scan.id} in this run: it is not a retest and has no baseline to compare against.`);
    }
    const baseline = requireScan(state, scan.linkedScanId);
    const prior = baseline.linkedScanId ? (state.findings[baseline.linkedScanId] ?? []) : [];
    const comparison = buildComparison(baseline.id, state.findings[baseline.id] ?? [], scan.id, state.findings[scan.id] ?? [], prior);
    const by = (r: keyof ReturnType<typeof countResolutions>) => comparison.findings.filter((e) => e.resolution === r).map((e) => (e.baseline ?? e.candidate)!.id);
    const before = state.decisions[baseline.id];
    const after = state.decisions[scan.id];
    return answer(
      `Compared with baseline ${baseline.id} (${baseline.releaseVersion ?? "unlabelled"}): ${by("resolved").length} fixed and verified (${list(by("resolved"))}); ${by("persistent").length} still open (${list(by("persistent"))}); ${by("new").length + by("reopened").length} new (${list([...by("new"), ...by("reopened")])}); ${by("not_retested").length} not retested (${list(by("not_retested"))}). A finding counts as fixed only because the same test passed in ${scan.id}. The decision moved from ${before ? word(before.result) : "unknown"} to ${after ? word(after.result) : "no decision yet"}.`,
    );
  }

  if (/(remediat|how do i|what should|recommend|\bfix\b)/.test(q)) {
    const failed = (state.findings[scan.id] ?? []).filter((f) => f.status === "failed");
    if (failed.length === 0) return answer(`Scan ${scan.id} recorded no failed findings, so there is no remediation to apply.`);
    return answer(
      `Remediation for the ${failed.length} failed finding${failed.length === 1 ? "" : "s"} in scan ${scan.id}: ${failed
        .slice(0, 4)
        .map((f) => `${f.id} — ${f.remediation}`)
        .join(" ")}${failed.length > 4 ? ` ${failed.length - 4} more are listed in the vulnerability centre.` : ""}`,
    );
  }

  if (/coverage|owasp|test(ed)?\b|matrix|control|mandatory/.test(q)) {
    const coverage = coverageOf(state, scan.id);
    const gaps = coverage.categories.filter((c) => c.status !== "passed" && c.status !== "failed");
    const mandatory = coverage.categories.filter((c) => ["A01", "API1", "API5", "A07", "API2"].includes(c.control));
    return answer(
      `Coverage for scan ${scan.id}: ${coverage.summary} Mandatory controls: ${mandatory.map((c) => `${c.control} ${c.status.replace("_", " ")}`).join(", ")}.${gaps.length > 0 ? ` Not verified: ${gaps.slice(0, 6).map((c) => `${c.control} — ${c.reason}`).join(" ")}` : ""}`,
    );
  }

  return answer(
    `I do not have that information in this run. For scan ${scan.id} I can explain the release decision, what changed since the baseline, the OWASP coverage, or a specific finding (for example F-${scan.id === "S-101" ? "09" : "17"}).`,
  );
}

/* ------------------------------------------------------------------ */
/* Service                                                             */
/* ------------------------------------------------------------------ */

export const mockApi: AssurixApi = {
  mode: "demo",

  async getHealth(): Promise<HealthStatus> {
    await latency();
    return { status: "ok", version: "demo service 1.0.0", aiEnabled: null, aiProvider: null, aiModel: null, aiAvailable: null, aiConfigError: null, aiLastError: null, aiCheckedAt: null, engineAvailable: null, source: `demo service — ${SYNTHETIC_FIXTURE}` };
  },

  async testAi() {
    await latency();
    return { ok: false, provider: null, model: null, error: "Demo mode does not call a live AI provider", checkedAt: new Date().toISOString() };
  },

  async listProjects(): Promise<ProjectList> {
    await latency();
    return { projects: loadState().projects, failed: [] };
  },

  async getProject(id: string): Promise<Project> {
    await latency();
    const project = loadState().projects.find((p) => p.id === id);
    if (!project) throw new ApiError(404, "Project not found", `No project ${id} is registered.`);
    return project;
  },

  async createProject(input: CreateProjectInput): Promise<Project> {
    await latency();
    const problem = targetProblem(input.baseUrl);
    if (problem) throw new ApiError(422, "Target rejected", problem);
    if (!input.authorizationConfirmed) {
      throw new ApiError(422, "Authorisation not confirmed", "Confirm that you are authorised to test this target.");
    }
    const state = loadState();
    const project: Project = {
      id: `proj_${Date.now().toString(36)}`,
      name: input.name.trim() || input.baseUrl.trim(),
      description: null,
      environment: "sandbox",
      owner: input.owner,
      targetUrl: input.baseUrl.trim().replace(/\/$/, ""),
      releases: [],
      createdAt: new Date().toISOString(),
      archived: false,
    };
    state.projects.unshift(project);
    if (input.specText) state.specs[project.id] = input.specText;
    return project;
  },

  async addReleaseLabel(projectId: string, version: string): Promise<Release> {
    await latency();
    const state = loadState();
    const project = state.projects.find((p) => p.id === projectId);
    if (!project) throw new ApiError(404, "Project not found", `No project ${projectId} is registered.`);
    const label = version.trim();
    if (!label) throw new ApiError(422, "Release label required", "Enter a release label such as v2.4.0.");
    if (project.releases.some((r) => r.version === label)) throw new ApiError(422, "Duplicate release label", `${label} already exists on this project.`);
    const release: Release = { id: `rel_${Date.now().toString(36)}`, projectId, version: label, createdAt: new Date().toISOString() };
    project.releases.push(release);
    return release;
  },

  async archiveProject(projectId: string): Promise<void> {
    await latency();
    const project = loadState().projects.find((p) => p.id === projectId);
    if (project) project.archived = true;
  },

  async getSpec(projectId: string): Promise<string | null> {
    await latency();
    const state = loadState();
    return state.specs[projectId] ?? (projectId === DEMO_PROJECT_ID ? FIXTURE_SPEC : null);
  },

  async createPlan(projectId: string): Promise<ProjectPlanResult> {
    await latency();
    return {
      projectId,
      source: "fallback",
      note: "Demo mode: using deterministic synthetic test plan.",
      tests: PLANNED_TESTS,
    };
  },

  async listScans(): Promise<Scan[]> {
    await latency();
    return loadState().scans;
  },

  async getScan(id: string): Promise<Scan> {
    await latency();
    return requireScan(loadState(), id);
  },

  async createScan(input: CreateScanInput): Promise<Scan> {
    await latency();
    const state = loadState();
    const project = state.projects.find((p) => p.id === input.projectId);
    if (!project) throw new ApiError(404, "Project not found", `No project ${input.projectId} is registered.`);
    const release = project.releases.find((r) => r.id === input.releaseId);
    if (!release) throw new ApiError(404, "Release not found", `No release ${input.releaseId} on ${project.name}.`);
    if (!input.authorizationConfirmed) {
      throw new ApiError(422, "Authorisation not confirmed", "A scan cannot start without an explicit authorisation acknowledgement.");
    }
    if (input.profile === "retest" && !input.baselineScanId) {
      throw new ApiError(422, "Baseline scan required", "A retest profile requires a linked baseline scan.");
    }
    const unsupported = input.modules.filter((m) => m !== "web" && m !== "api");
    if (unsupported.length > 0) {
      throw new ApiError(422, "Module not available", `${unsupported.join(", ")} is not implemented in engine v1.`);
    }
    if (input.baselineScanId) {
      const baseline = requireScan(state, input.baselineScanId);
      if (baseline.status !== "completed") throw new ApiError(409, "Baseline not completed", "A retest requires a completed baseline scan.");
    }
    return startSimulatedScan(state, {
      projectId: project.id,
      releaseId: release.id,
      releaseVersion: release.version,
      profile: input.profile,
      linkedScanId: input.baselineScanId,
      baseUrl: project.targetUrl,
    });
  },

  async cancelScan(id: string): Promise<void> {
    await latency();
    const state = loadState();
    if (!cancelSimulatedScan(state, id)) {
      throw new ApiError(409, "Scan cannot be cancelled", "Only queued or running scans can be cancelled.");
    }
  },

  async getPlannedTests(scanId: string): Promise<{ tests: PlannedTest[]; audit: PlanAudit }> {
    await latency();
    requireScan(loadState(), scanId);
    return { tests: PLANNED_TESTS, audit: PLAN_AUDIT };
  },

  async listLogs(scanId: string): Promise<string[]> {
    await latency();
    const state = loadState();
    requireScan(state, scanId);
    return state.logs[scanId] ?? [];
  },

  async listFindings(scanId: string): Promise<Finding[]> {
    await latency();
    const state = loadState();
    requireScan(state, scanId);
    return [...(state.findings[scanId] ?? [])];
  },

  async listEvidence(scanId: string): Promise<Evidence[]> {
    await latency();
    const state = loadState();
    requireScan(state, scanId);
    const findings = state.findings[scanId] ?? [];
    const exchanges = findings.map(httpEvidence).filter((e): e is Evidence => e !== null);
    const burst = findings.find((f) => f.testId === "rate_limit_burst");
    const logs: Evidence[] = burst
      ? [{
          id: `ev-log-${scanId}`,
          type: "engine_log",
          source: "rate_limit_burst",
          scanId,
          timestamp: burst.timestamp,
          linkedTestId: "rate_limit_burst",
          linkedFindingId: burst.status === "failed" ? burst.id : null,
          request: null,
          response: null,
          logText: RATE_LIMIT_LOG,
        }]
      : [];
    return [...exchanges, ...logs];
  },

  async getCoverage(scanId: string): Promise<CoverageReport> {
    await latency();
    const state = loadState();
    requireScan(state, scanId);
    return coverageOf(state, scanId);
  },

  async getDecision(scanId: string): Promise<ReleaseDecision> {
    await latency();
    return decisionOrThrow(loadState(), scanId);
  },

  async getComparison(baselineScanId: string, candidateScanId: string): Promise<ComparisonResult> {
    await latency();
    const state = loadState();
    const baseline = requireScan(state, baselineScanId);
    requireScan(state, candidateScanId);
    const prior = baseline.linkedScanId ? (state.findings[baseline.linkedScanId] ?? []) : [];
    const comparison = buildComparison(baselineScanId, state.findings[baselineScanId] ?? [], candidateScanId, state.findings[candidateScanId] ?? [], prior);
    const tally = countResolutions(comparison.findings);
    const oldRes = state.decisions[baselineScanId]?.result === "approved" ? "GO" : "NO-GO";
    const newRes = state.decisions[candidateScanId]?.result === "approved" ? "GO" : "NO-GO";
    return {
      comparison,
      source: "client",
      narration: `Retest: ${tally.resolved} fixed, ${tally.persistent} still open, ${tally.new + tally.reopened} new. Decision changed from ${oldRes} to ${newRes}.`,
      narrationAiGenerated: false,
    };
  },

  async getInventory(scanId: string): Promise<ApiEndpoint[]> {
    await latency();
    const state = loadState();
    const scan = requireScan(state, scanId);
    const spec = scan.projectId ? await this.getSpec(scan.projectId) : null;
    return buildInventory(summariseSpec(spec).paths, state.findings[scanId] ?? []);
  },

  async getAttackPaths(scanId: string): Promise<AttackPathPayload> {
    await latency();
    const state = loadState();
    requireScan(state, scanId);
    const failed = (state.findings[scanId] ?? []).filter((f) => f.status === "failed");
    return {
      runId: scanId,
      generatedAt: new Date().toISOString(),
      summary: {
        failedFindings: failed.length,
        totalPaths: 0,
        confirmedComponentPaths: 0,
        potentialPaths: 0,
        highestRisk: "Low",
        note: "Demo mode does not generate backend attack paths. Use backend mode for evidence-backed attack-path mapping.",
      },
      nodes: [],
      edges: [],
      paths: [],
      relationships: [],
    };
  },

  async getReportUrl(): Promise<string | null> {
    await latency();
    return null; // No backend in demo mode: reports are assembled and downloaded by the web client.
  },

  async getRunSummary(scanId: string): Promise<RunSummaryResult> {
    await latency();
    const state = loadState();
    requireScan(state, scanId);
    const cov = coverageOf(state, scanId);
    const decision = state.decisions[scanId];
    const verdict = decision ? (decision.result === "approved" ? "GO" : "NO-GO") : "PENDING";
    return {
      summary: `${cov.summary} The release decision is ${verdict}${decision?.reasons[0] ? `: ${decision.reasons[0]}` : "."}`,
      aiGenerated: false,
    };
  },

  async getPolicy(): Promise<PolicyDoc> {
    await latency();
    return makePolicyDoc(loadState().policyJson, "demo");
  },

  async updatePolicy(rawJson: string): Promise<PolicyDoc> {
    await latency();
    if (!parsePolicyJson(rawJson)) {
      throw new ApiError(422, "Unrecognised policy shape", "The policy must be a JSON object with block_on (array), require_scan_complete and fail_on_errors (booleans).");
    }
    const state = loadState();
    state.policyJson = JSON.stringify(JSON.parse(rawJson), null, 2);
    return makePolicyDoc(state.policyJson, "demo");
  },

  async chat(question: string, context: ChatContext, _history: ChatMessage[]): Promise<ChatAnswer> {
    await latency();
    return grounded(loadState(), question, context);
  },

  async listNotifications(): Promise<NotificationItem[]> {
    await latency();
    return [...loadState().notifications];
  },

  async markNotificationRead(id: string): Promise<void> {
    await latency();
    const item = loadState().notifications.find((n) => n.id === id);
    if (item) item.read = true;
  },
};
