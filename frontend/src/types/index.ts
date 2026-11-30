/**
 * ASSURIX shared data contracts (spec item 34).
 *
 * The backend's frozen finding format (project brief §7) arrives snake_case
 * and is normalised to these camelCase types at the service boundary, then
 * validated with Zod (`types/schemas.ts`). Contract violations surface as
 * errors — never as silently rendered fake data.
 *
 * Naming: a backend "run" is a "scan" in the UI.
 */

export type Severity = "Critical" | "High" | "Medium" | "Low" | "Info";
export const SEVERITY_ORDER: readonly Severity[] = ["Critical", "High", "Medium", "Low", "Info"];

export type FindingStatus = "passed" | "failed" | "error" | "not_tested" | "not_applicable";
export type CoverageStatus = "passed" | "failed" | "partial" | "not_tested" | "not_applicable";
export type ScanStatus = "queued" | "running" | "completed" | "failed" | "cancelled";
/** Authoritative backend decision only. */
export type DecisionResult = "approved" | "blocked";
/** UI gate state: pending/error are fail-closed display states, never decisions. */
export type GateState = DecisionResult | "pending" | "error";
export type Resolution = "resolved" | "persistent" | "new" | "reopened" | "not_retested";
export type ScanProfile = "quick" | "full" | "api" | "retest";
export type ScanModule = "web" | "api" | "dependency" | "source" | "configuration";
export type Confidence = "confirmed" | "high" | "medium" | "low";
export type FindingSource = "engine" | "integration" | "manual";
export type Framework = "web2025" | "api2023";
export type ProjectEnvironment = "sandbox" | "staging" | "production-model";

export type ControlId =
  | "A01" | "A02" | "A03" | "A04" | "A05" | "A06" | "A07" | "A08" | "A09" | "A10"
  | "API1" | "API2" | "API3" | "API4" | "API5" | "API6" | "API7" | "API8" | "API9" | "API10";

export interface SeverityCounts {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
}

export interface TestCounts {
  executed: number;
  passed: number;
  failed: number;
  errored: number;
  skipped: number;
}

/* ---------- projects ---------- */

export interface Release {
  id: string;
  projectId: string;
  /** Release-manager label for the build under test, e.g. "v2.4.0". */
  version: string;
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  environment: ProjectEnvironment | null;
  owner: string | null;
  /** Authorised target — approved by the backend allowlist, never arbitrary. */
  targetUrl: string;
  releases: Release[];
  createdAt: string | null;
  archived: boolean;
}

/* ---------- scans ---------- */

export interface ModuleProgress {
  module: ScanModule;
  status: "pending" | "running" | "completed" | "failed" | "skipped";
  testsDone?: number;
  testsTotal?: number;
}

export interface ScanProgress {
  /** Backend-reported percent; null means "progress not reported". */
  percent: number | null;
  currentModule: ScanModule | null;
  modules: ModuleProgress[];
  note?: string;
}

export interface Scan {
  id: string;
  projectId: string | null;
  releaseId: string | null;
  releaseVersion: string | null;
  profile: ScanProfile | null;
  modules: ScanModule[];
  status: ScanStatus;
  baseUrl: string | null;
  policyId: string | null;
  /** For retests: the baseline scan this run is linked to. */
  linkedScanId: string | null;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  progress: ScanProgress | null;
  errorReason: string | null;
  createdAt: string;
}

/* ---------- evidence ---------- */

export interface RedactedHttpRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
}

export interface RedactedHttpResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string | null;
}

export interface Evidence {
  id: string;
  type: "http_exchange" | "engine_log";
  source: string;
  scanId: string;
  timestamp: string;
  linkedTestId: string | null;
  linkedFindingId: string | null;
  request: RedactedHttpRequest | null;
  response: RedactedHttpResponse | null;
  logText: string | null;
}

/* ---------- findings ---------- */

/** The frozen finding contract (project brief §7) after key normalisation. */
export interface RawFinding {
  id: string;
  runId: string;
  control: ControlId;
  testId: string;
  endpoint: string;
  status: FindingStatus;
  severity: Severity;
  title: string;
  remediation: string;
  request: RedactedHttpRequest | null;
  response: RedactedHttpResponse | null;
  timestamp: string;
  aiExplanation?: string;
  aiTriage?: string;
}

export interface Finding extends RawFinding {
  /* ---- derived deterministically by services/normalize.ts ---- */
  /** Secondary OWASP mapping from the fixed template catalog. */
  controlSecondary: ControlId | null;
  /** Fixed per-template severity (never AI, never UI). */
  templateSeverity: Severity;
  /** Derived from stored-evidence completeness, not a scanner score. */
  confidence: Confidence;
  source: FindingSource;
  module: ScanModule | null;
  expectedBehaviour: string;
  observedSummary: string;
  businessImpact: string;
  evidenceIds: string[];
  paymentEndpoint: boolean;
}

/* ---------- coverage ---------- */

export interface CoverageTestRow {
  testId: string;
  status: FindingStatus;
  endpoint: string;
  severity?: Severity;
  findingId?: string;
  note?: string;
}

export interface CoverageCategory {
  control: ControlId;
  framework: Framework;
  name: string;
  status: CoverageStatus;
  tests: CoverageTestRow[];
  /** Required for not_tested / partial / not_applicable rows. */
  reason: string | null;
  /** True when the control cannot be fully verified black-box. */
  reviewRequired: boolean;
}

export interface CoverageReport {
  scanId: string;
  categories: CoverageCategory[];
  /** Honest denominator, e.g. "9 of 20 controls executed; 11 not tested". */
  summary: string;
  executedCount: number;
  totalControls: number;
}

/* ---------- decision ---------- */

export interface DecisionRule {
  id: string;
  description: string;
  findingIds: string[];
  controls: ControlId[];
}

export interface ReleaseDecision {
  id: string;
  scanId: string;
  result: DecisionResult;
  policyLabel: string;
  decidedAt: string;
  triggeredRules: DecisionRule[];
  reasons: string[];
  warnings: string[];
}

/* ---------- plan ---------- */

export interface PlannedTest {
  testId: string;
  endpoint: string;
  /** null when the planner returned a control outside the 20-control catalog. */
  control: ControlId | null;
  reason: string;
  /** "baseline" tests always run; "ai_plan" came from the AI planner; "rule" from deterministic heuristics. */
  source: "baseline" | "ai_plan" | "rule";
}

export interface ProjectPlanResult {
  projectId: string;
  source: "ai" | "fallback";
  note: string | null;
  tests: PlannedTest[];
}

export interface RunSummaryResult {
  summary: string;
  aiGenerated: boolean;
}

export interface PlanAudit {
  proposed: number;
  accepted: number;
  dropped: { endpoint: string; reason: string }[];
}

/* ---------- comparison ---------- */

export interface ComparisonEntry {
  resolution: Resolution;
  baseline: Finding | null;
  candidate: Finding | null;
}

export interface Comparison {
  baselineScanId: string;
  candidateScanId: string;
  findings: ComparisonEntry[];
  /** Every test that ran in either scan, matched on testId + endpoint. */
  tests: {
    testId: string;
    endpoint: string;
    control: ControlId;
    baseline: Finding | null;
    candidate: Finding | null;
  }[];
}

/* ---------- policy ---------- */

/** Mirrors assurix/policy.json: block_on, require_scan_complete, fail_on_errors. */
export interface ParsedPolicy {
  blockOn: Severity[];
  requireScanComplete: boolean;
  failOnErrors: boolean;
}

export interface PolicyDoc {
  rawJson: string;
  parsed: ParsedPolicy | null;
  source: "backend" | "demo";
}

/* ---------- report ---------- */

export interface ReportSection {
  key: string;
  title: string;
  /** Plain text lines — rendered as React text nodes, never as HTML. */
  paragraphs: string[];
}

export interface ReportDocument {
  scanId: string;
  title: string;
  generatedAt: string;
  sections: ReportSection[];
  /** True when produced from SYNTHETIC FIXTURE data in demo mode. */
  synthetic: boolean;
  /** Who assembled this document. */
  assembler: string;
}

/* ---------- attack paths ---------- */

export type AttackPathStatus = "confirmed_components" | "potential";
export type AttackNodeKind = "entry" | "endpoint" | "vulnerability" | "resource" | "impact";

export interface AttackPathNode {
  id: string;
  label: string;
  kind: AttackNodeKind;
  severity?: Severity;
  endpoint?: string;
  findingId?: string;
  detail?: string;
  x: number;
  y: number;
}

export interface AttackPathEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  kind: string;
  pathIds: string[];
  evidenceFindingIds: string[];
}

export interface AttackPath {
  id: string;
  name: string;
  status: AttackPathStatus;
  riskScore: number;
  riskLevel: Severity;
  likelihood: "low" | "medium" | "high";
  confidence: "low" | "medium" | "high";
  startingPoint: string;
  nodeIds: string[];
  edgeIds: string[];
  findingIds: string[];
  endpoints: string[];
  steps: string[];
  preconditions: string[];
  evidence: string[];
  impact: string;
  remediation: string;
  riskReasoning: string[];
  validationNote: string;
}

export interface AttackPathRelationship {
  id: string;
  leftFindingId: string;
  rightFindingId: string;
  type: string;
  reason: string;
  status: string;
}

export interface AttackPathPayload {
  runId: string;
  generatedAt: string;
  summary: {
    failedFindings: number;
    totalPaths: number;
    confirmedComponentPaths: number;
    potentialPaths: number;
    highestRisk: Severity;
    note: string;
  };
  nodes: AttackPathNode[];
  edges: AttackPathEdge[];
  paths: AttackPath[];
  relationships: AttackPathRelationship[];
}

/* ---------- inventory ---------- */

export interface ApiEndpoint {
  id: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  /** Documented in the OpenAPI spec vs only observed by probes. */
  documented: boolean;
  requiresAuth: boolean | null;
  roles: string | null;
  /** Exercised by the mass-assignment template: true = unknown fields rejected. */
  schemaValidated: boolean | null;
  checkStatus: FindingStatus;
  linkedFindingIds: string[];
  responseStatus: number | null;
}

/* ---------- AI analyst ---------- */

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  /** True for every model-authored message — shown in the UI. */
  aiGenerated: boolean;
  citedFindingIds: string[];
  /** Backend answered without a model (AI_ENABLED=0) or on failure. */
  templateFallback: boolean;
}

export interface ChatAnswer {
  content: string;
  citedFindingIds: string[];
  aiGenerated: boolean;
  templateFallback: boolean;
}

export interface NotificationItem {
  id: string;
  kind: "scan_completed" | "scan_failed" | "release_blocked" | "retest_result";
  title: string;
  detail: string;
  createdAt: string;
  read: boolean;
  link: string | null;
}

export interface HealthStatus {
  status: "ok" | "degraded" | "unreachable";
  version: string | null;
  aiEnabled: boolean | null;
  aiProvider: string | null;
  aiModel: string | null;
  aiAvailable: boolean | null;
  aiConfigError: string | null;
  aiLastError: string | null;
  aiCheckedAt: string | null;
  engineAvailable: boolean | null;
  source: string;
}

export interface AiTestResult {
  ok: boolean;
  provider: string | null;
  model: string | null;
  error: string | null;
  checkedAt: string | null;
}

/* ---------- inputs ---------- */

export interface TestCredentials {
  username: string;
  password: string;
}

export interface CreateScanInput {
  projectId: string;
  releaseId: string;
  profile: ScanProfile;
  modules: ScanModule[];
  timeoutSeconds: number;
  /** Required authorisation acknowledgement. */
  authorizationConfirmed: boolean;
  baselineScanId: string | null;
  /** Demo only: name of the approved credential set (never raw secrets). */
  credentialRef: string | null;
  /** Real mode only: sent once to the backend in the run request; never stored client-side. */
  credentials: { normal: TestCredentials; admin: TestCredentials } | null;
}

export interface ProjectCredentials {
  user_a: { username: string; password: string; transaction_id?: number };
  user_b: { username: string; password: string; transaction_id?: number };
  admin?: { username: string; password: string };
}

export interface CreateProjectInput {
  name: string;
  baseUrl: string;
  owner: string | null;
  credentials: ProjectCredentials | null;
  /** Raw OpenAPI document text (JSON or YAML) as uploaded by the user. */
  specText: string | null;
  specFilename: string | null;
  authorizationConfirmed: boolean;
}

/* ---------- errors ---------- */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly title: string,
    public readonly detail?: string,
  ) {
    super(title);
    this.name = "ApiError";
  }
}

/** Raised when a backend response fails contract validation (item 34). */
export class ContractViolationError extends ApiError {
  constructor(detail: string) {
    super(570, "Response failed contract validation", detail);
    this.name = "ContractViolationError";
  }
}

/** Raised for routes the backend has not confirmed yet. */
export class EndpointUnconfirmedError extends ApiError {
  constructor(what: string) {
    super(501, "Backend endpoint not confirmed", `${what} — TODO(confirm with backend).`);
    this.name = "EndpointUnconfirmedError";
  }
}
