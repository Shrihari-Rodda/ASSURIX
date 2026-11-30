/**
 * Typed service contract (spec item 33). The real backend client and the
 * explicit demo service both implement this interface, so the whole UI is
 * written against one seam.
 *
 * Backend route status against the project brief §11:
 *   confirmed    POST /projects · GET /projects/{id} · POST /projects/{id}/plan ·
 *                POST /runs · GET /runs/{id} · GET /runs/{id}/planned-tests ·
 *                GET /runs/{id}/findings · GET /findings/{id}/evidence ·
 *                GET /runs/{id}/coverage · GET /runs/{a}/diff/{b} ·
 *                GET /runs/{id}/report?fmt= · POST /chat · GET/PUT /policy · GET /health
 *   unconfirmed  response shapes for all of the above, run list, run logs,
 *                cancel, notifications  →  TODO(confirm with backend)
 *
 * The backend source was still empty when this was written, so every
 * confirmed route's *shape* is an assumption marked in services/backend.ts.
 */
import type {
  ApiEndpoint,
  AttackPathPayload,
  ChatAnswer,
  ChatMessage,
  Comparison,
  CoverageReport,
  CreateProjectInput,
  CreateScanInput,
  Evidence,
  Finding,
  AiTestResult,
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

export interface ChatContext {
  scanId: string | null;
  findingId: string | null;
}

export interface ComparisonResult {
  comparison: Comparison;
  /** "backend" = GET /runs/{a}/diff/{b}; "client" = computed from stored findings. */
  source: "backend" | "client";
  narration?: string;
  narrationAiGenerated?: boolean;
}

export interface ProjectList {
  projects: Project[];
  /** Registered projects the backend could not serve. */
  failed: { id: string; title: string }[];
}

export interface AssurixApi {
  readonly mode: "demo" | "backend";

  getHealth(): Promise<HealthStatus>;
  testAi(): Promise<AiTestResult>;

  // ---- projects ----
  listProjects(): Promise<ProjectList>;
  getProject(id: string): Promise<Project>;
  createProject(input: CreateProjectInput): Promise<Project>;
  /** Release labels are browser-local metadata until the backend has a release route. */
  addReleaseLabel(projectId: string, version: string): Promise<Release>;
  archiveProject(projectId: string): Promise<void>;
  /** Uploaded OpenAPI document text, or null when none was uploaded. */
  getSpec(projectId: string): Promise<string | null>;
  createPlan(projectId: string): Promise<ProjectPlanResult>;

  // ---- scans (backend "runs") ----
  listScans(): Promise<Scan[]>;
  getScan(id: string): Promise<Scan>;
  createScan(input: CreateScanInput): Promise<Scan>;
  cancelScan(id: string): Promise<void>;
  getPlannedTests(scanId: string): Promise<{ tests: PlannedTest[]; audit: PlanAudit }>;
  /** Redacted engine log lines; throws EndpointUnconfirmedError when not exposed. */
  listLogs(scanId: string): Promise<string[]>;

  // ---- findings + evidence ----
  listFindings(scanId: string): Promise<Finding[]>;
  listEvidence(scanId: string): Promise<Evidence[]>;

  // ---- coverage, decision, comparison ----
  getCoverage(scanId: string): Promise<CoverageReport>;
  /** Authoritative decision. Throws for scans that are not completed or have no decision. */
  getDecision(scanId: string): Promise<ReleaseDecision>;
  getComparison(baselineScanId: string, candidateScanId: string): Promise<ComparisonResult>;

  // ---- inventory ----
  getInventory(scanId: string): Promise<ApiEndpoint[]>;

  // ---- attack paths ----
  getAttackPaths(scanId: string): Promise<AttackPathPayload>;

  // ---- reports ----
  /** Direct backend report URL, or null when the backend cannot serve that format. */
  getReportUrl(scanId: string, fmt: "html" | "pdf"): Promise<string | null>;
  getRunSummary(scanId: string): Promise<RunSummaryResult>;

  // ---- policy ----
  getPolicy(): Promise<PolicyDoc>;
  updatePolicy(rawJson: string): Promise<PolicyDoc>;

  // ---- AI analyst (assistive only; never authoritative) ----
  chat(question: string, context: ChatContext, history: ChatMessage[]): Promise<ChatAnswer>;

  // ---- notifications ----
  listNotifications(): Promise<NotificationItem[]>;
  markNotificationRead(id: string): Promise<void>;
}

export const QUERY_KEYS = {
  health: ["health"] as const,
  projects: ["projects"] as const,
  project: (id: string) => ["project", id] as const,
  scans: ["scans"] as const,
  scan: (id: string) => ["scan", id] as const,
  plannedTests: (id: string) => ["planned-tests", id] as const,
  logs: (id: string) => ["logs", id] as const,
  findings: (id: string) => ["findings", id] as const,
  evidence: (id: string) => ["evidence", id] as const,
  coverage: (id: string) => ["coverage", id] as const,
  decision: (id: string) => ["decision", id] as const,
  comparison: (a: string, b: string) => ["comparison", a, b] as const,
  inventory: (id: string) => ["inventory", id] as const,
  attackPaths: (id: string) => ["attack-paths", id] as const,
  policy: ["policy"] as const,
  notifications: ["notifications"] as const,
};
