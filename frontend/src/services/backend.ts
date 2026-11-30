/**
 * Real-mode client against the ASSURIX FastAPI backend (brief §11).
 *
 * IMPORTANT — the backend source was still empty when this was written, so
 * the routes below follow the brief's endpoint list but every response SHAPE
 * is an assumption. Each mapper is tolerant across the plausible key names
 * and fails visibly (ContractViolationError) when it cannot read a payload.
 * The one hard rule: the decision is fail-closed — an unrecognised or
 * missing GO / NO-GO never renders as APPROVED.
 *
 * TODO(confirm with backend) markers show where a shape must be verified.
 */
import { CONTROL_CATALOG } from "@/data/catalog";
import { ApiError, ContractViolationError } from "@/types";
import type {
  ApiEndpoint,
  AttackPathPayload,
  ChatAnswer,
  ChatMessage,
  ComparisonEntry,
  CoverageCategory,
  CoverageReport,
  CoverageStatus,
  CreateProjectInput,
  CreateScanInput,
  DecisionRule,
  Evidence,
  Finding,
  AiTestResult,
  HealthStatus,
  PlanAudit,
  PlannedTest,
  PolicyDoc,
  Project,
  ProjectPlanResult,
  RawFinding,
  Release,
  ReleaseDecision,
  RunSummaryResult,
  Scan,
  ScanModule,
  ScanProfile,
  ScanStatus,
} from "@/types";
import { chatAnswerSchema, controlSchema, coverageStatusSchema, findingStatusSchema, parseOrThrow, rawFindingSchema } from "@/types/schemas";
import { apiBaseUrl, request } from "./client";
import type { AssurixApi, ChatContext, ComparisonResult, ProjectList } from "./contract";
import { buildComparison, keyOf } from "./compare";
import {
  emptyProjectMeta,
  readProjectMeta,
  readRunMeta,
  updateProjectMeta,
  writeRunMeta,
} from "./local-store";
import { buildInventory, deriveFinding, httpEvidence } from "./normalize";
import { summariseSpec } from "./openapi";
import { makePolicyDoc } from "./policy";

/* ---------------- small helpers ---------------- */

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

function toCamel(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toCamel);
  if (!isObj(value)) return value;
  const out: Obj = {};
  for (const [k, v] of Object.entries(value)) {
    out[k.replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase())] = toCamel(v);
  }
  return out;
}

const camelled = (v: unknown): Obj | null => (isObj(toCamel(v)) ? (toCamel(v) as Obj) : null);

function pick(o: Obj, ...keys: string[]): unknown {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
}

function str(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "string") return v === "" ? null : v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function date(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) {
    const ms = v < 1e12 ? v * 1000 : v;
    return new Date(ms).toISOString();
  }
  const s = str(v);
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const stringList = (v: unknown): string[] => listOf(v).map((x) => str(x) ?? "").filter(Boolean);

const MODULES: readonly ScanModule[] = ["web", "api", "dependency", "source", "configuration"];
const PROFILES: readonly ScanProfile[] = ["quick", "full", "api", "retest"];

/* ---------------- scans (backend "runs") ---------------- */
// TODO(confirm with backend): GET /runs/{id} response shape.

const RUN_STATUS: Record<string, ScanStatus> = {
  queued: "queued", pending: "queued", running: "running", in_progress: "running",
  completed: "completed", complete: "completed", done: "completed", finished: "completed",
  failed: "failed", error: "failed", cancelled: "cancelled", canceled: "cancelled",
};

async function fetchRun(id: string): Promise<{ scan: Scan; decision: unknown }> {
  const raw = await request<unknown>(`/runs/${encodeURIComponent(id)}`);
  const body = camelled(raw);
  if (!body) throw new ContractViolationError(`GET /runs/${id} did not return an object.`);
  const run = isObj(body.run) ? body.run : body;
  const meta = readRunMeta()[id];
  const rawStatus = (str(pick(run, "status", "state")) ?? "").toLowerCase();
  const status: ScanStatus = RUN_STATUS[rawStatus] ?? "queued";
  const startedAt = date(pick(run, "startedAt"));
  const finished = status === "completed" || status === "failed" || status === "cancelled";
  const completedAt = finished ? date(pick(run, "completedAt", "finishedAt", "endedAt")) : null;
  const progressRaw = pick(run, "progress");
  const percent = typeof progressRaw === "number" ? Math.max(0, Math.min(100, progressRaw)) : isObj(progressRaw) ? num(progressRaw.percent) : null;
  const profileRaw = str(pick(run, "profile"));
  const createdAt = meta?.createdAt ?? date(pick(run, "createdAt", "created")) ?? new Date(0).toISOString();

  const scan: Scan = {
    id: str(run.id) ?? id,
    projectId: meta?.projectId ?? str(pick(run, "projectId")),
    releaseId: meta?.releaseId ?? null,
    releaseVersion: meta?.releaseVersion ?? str(pick(run, "release", "releaseVersion")),
    profile: meta?.profile ?? (PROFILES.find((p) => p === profileRaw?.toLowerCase()) ?? null),
    modules: stringList(run.modules).filter((m): m is ScanModule => (MODULES as readonly string[]).includes(m)),
    status,
    baseUrl: str(pick(run, "baseUrl", "targetUrl")),
    policyId: str(pick(run, "policyId", "policy")),
    linkedScanId: str(pick(run, "previousRunId", "linkedRunId", "baselineRunId", "retestOf", "parentRunId")),
    startedAt,
    completedAt,
    durationMs: startedAt && completedAt ? Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)) : null,
    progress:
      percent === null
        ? null
        : { percent, currentModule: null, modules: [], note: "Progress percent as reported by the backend." },
    errorReason: str(pick(run, "error", "errorReason", "failureReason")) ??
      (RUN_STATUS[rawStatus] ? null : `The backend sent an unrecognised run status: "${rawStatus}".`),
    createdAt,
  };
  return { scan, decision: run.decision ?? null };
}

async function getScan(id: string): Promise<Scan> {
  return (await fetchRun(id)).scan;
}

async function listScans(): Promise<Scan[]> {
  const raw = await request<unknown>("/runs");
  const camel = toCamel(raw);
  const items = Array.isArray(camel) ? camel : isObj(camel) ? listOf(pick(camel, "runs", "items")) : [];
  const metas = readRunMeta();
  const scans: Scan[] = [];
  for (const item of items) {
    const o = camelled(item);
    const id = o ? str(pick(o, "runId", "id")) : null;
    if (!o || !id) continue;
    const meta = metas[id];
    const rawStatus = (str(pick(o, "status", "state")) ?? "").toLowerCase();
    const createdAt = date(pick(o, "createdAt", "created")) ?? meta?.createdAt ?? new Date(0).toISOString();
    scans.push({
      id,
      projectId: str(pick(o, "projectId")) ?? meta?.projectId ?? null,
      releaseId: meta?.releaseId ?? null,
      releaseVersion: meta?.releaseVersion ?? null,
      profile: meta?.profile ?? null,
      modules: [],
      status: RUN_STATUS[rawStatus] ?? "queued",
      baseUrl: str(pick(o, "baseUrl", "targetUrl")),
      policyId: null,
      linkedScanId: str(pick(o, "previousRunId", "linkedRunId")),
      startedAt: createdAt,
      completedAt: RUN_STATUS[rawStatus] === "completed" ? createdAt : null,
      durationMs: null,
      progress: null,
      errorReason: RUN_STATUS[rawStatus] === "failed" ? "Scan execution failed." : null,
      createdAt,
    });
  }
  return scans;
}

// TODO(confirm with backend): POST /runs body shape.
async function createScan(input: CreateScanInput): Promise<Scan> {
  if (!input.authorizationConfirmed) {
    throw new ApiError(422, "Authorisation not confirmed", "A scan cannot start without an explicit authorisation acknowledgement.");
  }
  const project = await getProject(input.projectId);
  const release = project.releases.find((r) => r.id === input.releaseId);
  const raw = await request<unknown>("/runs", {
    method: "POST",
    body: {
      project_id: input.projectId,
      base_url: project.targetUrl,
      release: release?.version ?? null,
      profile: input.profile,
      modules: input.modules,
      timeout_seconds: input.timeoutSeconds,
      credentials: input.credentials ?? {},
      authorized: true,
      previous_run_id: input.baselineScanId,
    },
  });
  const body = camelled(raw);
  const id = body ? str(pick(body, "runId", "id")) : null;
  if (!id) throw new ContractViolationError("POST /runs response does not contain a run id.");
  writeRunMeta(id, {
    projectId: input.projectId,
    releaseId: input.releaseId,
    releaseVersion: release?.version ?? "",
    profile: input.profile,
    createdAt: new Date().toISOString(),
  });
  return getScan(id);
}

/* ---------------- findings + evidence ---------------- */

async function listFindings(scanId: string): Promise<Finding[]> {
  // TODO(confirm with backend): bare array vs {findings: [...]}.
  const raw = await request<unknown>(`/runs/${encodeURIComponent(scanId)}/findings`);
  const camel = toCamel(raw);
  const items = Array.isArray(camel) ? camel : isObj(camel) ? listOf(pick(camel, "findings", "items", "results")) : null;
  if (!items) throw new ContractViolationError("GET /runs/{id}/findings did not return a list of findings.");
  return items.map((item) => {
    const o = isObj(item) ? { ...item } : {};
    const normHttp = (v: unknown, isResp: boolean): unknown => {
      if (!isObj(v) || Object.keys(v).length === 0) return null;
      const body = v.body ?? v.text ?? v.json ?? v.bodyExcerpt ?? null;
      return isResp
        ? { status: v.status ?? v.statusCode ?? 0, statusText: v.statusText ?? "", headers: v.headers ?? {}, body }
        : { method: v.method ?? "", url: v.url ?? v.path ?? "", headers: v.headers ?? {}, body };
    };
    o.request = normHttp(o.request, false);
    o.response = normHttp(o.response, true);
    const parsed = parseOrThrow(rawFindingSchema, o, "finding");
    return deriveFinding({ ...parsed, runId: parsed.runId ?? scanId } as RawFinding);
  });
}

async function listEvidence(scanId: string): Promise<Evidence[]> {
  const findings = await listFindings(scanId);
  return findings.map(httpEvidence).filter((e): e is Evidence => e !== null);
}

async function listLogs(scanId: string): Promise<string[]> {
  const raw = await request<unknown>(`/runs/${encodeURIComponent(scanId)}/logs`);
  const camel = toCamel(raw);
  const items = Array.isArray(camel) ? camel : isObj(camel) ? listOf(pick(camel, "logs", "lines")) : [];
  return items.map((x) => str(x) ?? "").filter(Boolean);
}

async function cancelScan(scanId: string): Promise<void> {
  await request<unknown>(`/runs/${encodeURIComponent(scanId)}/cancel`, { method: "POST" });
}

async function listNotifications(): Promise<import("@/types").NotificationItem[]> {
  const raw = await request<unknown>("/notifications");
  const camel = toCamel(raw);
  const items = Array.isArray(camel) ? camel : isObj(camel) ? listOf(pick(camel, "notifications", "items")) : [];
  return items.flatMap((item) => {
    const o = camelled(item);
    const id = o ? str(pick(o, "id")) : null;
    if (!o || !id) return [];
    return [{
      id,
      kind: (str(pick(o, "kind")) ?? "scan_completed") as import("@/types").NotificationItem["kind"],
      title: str(pick(o, "title")) ?? "Notification",
      detail: str(pick(o, "detail", "body", "message")) ?? "",
      link: str(pick(o, "scanId")) ? `/app/scans/${str(pick(o, "scanId"))}` : null,
      createdAt: date(pick(o, "createdAt")) ?? new Date(0).toISOString(),
      read: pick(o, "read") === true,
    }];
  });
}

async function markNotificationRead(id: string): Promise<void> {
  await request<unknown>(`/notifications/${encodeURIComponent(id)}/read`, { method: "POST" });
}

function mapPlanSource(raw: unknown, baselineFlag: unknown): PlannedTest["source"] {
  if (raw === "ai" || raw === "ai_plan") return "ai_plan";
  if (raw === "baseline" || baselineFlag === true) return "baseline";
  return "rule";
}

function mapPlannedTestList(items: unknown[]): PlannedTest[] {
  const tests: PlannedTest[] = [];
  for (const item of items) {
    const o = camelled(item);
    const testId = o ? str(pick(o, "testId", "test", "template")) : null;
    if (!o || !testId) continue;
    const controlParsed = controlSchema.safeParse(pick(o, "control", "owasp"));
    tests.push({
      testId,
      endpoint: str(pick(o, "endpoint", "path", "target")) ?? "",
      control: controlParsed.success ? controlParsed.data : null,
      reason: str(pick(o, "reason", "why", "justification")) ?? "",
      source: mapPlanSource(pick(o, "source"), pick(o, "baseline")),
    });
  }
  return tests;
}

async function getPlannedTests(scanId: string): Promise<{ tests: PlannedTest[]; audit: PlanAudit }> {
  // TODO(confirm with backend): GET /runs/{id}/planned-tests response shape.
  const raw = await request<unknown>(`/runs/${encodeURIComponent(scanId)}/planned-tests`);
  const camel = toCamel(raw);
  const body = isObj(camel) ? camel : null;
  const items = Array.isArray(camel) ? camel : body ? pick(body, "tests", "plannedTests", "plan", "items") : null;
  if (!Array.isArray(items)) throw new ContractViolationError("GET /runs/{id}/planned-tests did not return a list of tests.");

  const tests = mapPlannedTestList(items);
  const dropped = listOf(body ? pick(body, "dropped", "droppedEndpoints", "rejected") : []).flatMap((d) => {
    const o = camelled(d);
    return [{ endpoint: (o ? str(pick(o, "endpoint", "path")) : str(d)) ?? "", reason: (o ? str(pick(o, "reason")) : null) ?? "Not present in the OpenAPI spec." }];
  });
  const proposed = body ? num(pick(body, "proposed", "proposedCount")) : null;
  return { tests, audit: { proposed: proposed ?? tests.length + dropped.length, accepted: tests.length, dropped } };
}

/* ---------------- decision (fail-closed) ---------------- */

function mapDecision(raw: unknown, scan: Scan): ReleaseDecision | null {
  if (!isObj(raw)) return null;
  const resultRaw = (str(pick(raw, "result", "decision", "verdict")) ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const result = resultRaw === "go" || resultRaw === "approved" ? "approved" : resultRaw === "nogo" || resultRaw === "blocked" || resultRaw === "rejected" ? "blocked" : null;
  if (!result) return null; // unrecognised → never APPROVED

  const ruleItems = listOf(pick(raw, "triggeredRules", "triggered", "rules"));
  const triggeredRules: DecisionRule[] = ruleItems.flatMap((item) => {
    if (typeof item === "string") return [{ id: `R${ruleItems.indexOf(item) + 1}`, description: item, findingIds: [], controls: [] }];
    const o = camelled(item);
    if (!o) return [];
    const ids = listOf(pick(o, "findingIds", "findings")).map((f) => (isObj(toCamel(f)) ? str(pick(toCamel(f) as Obj, "id")) : str(f)) ?? "").filter(Boolean);
    return [{
      id: str(pick(o, "id", "rule", "ruleId")) ?? "R",
      description: str(pick(o, "description", "reason", "message")) ?? "",
      findingIds: ids,
      controls: listOf(pick(o, "controls")).flatMap((c) => { const p = controlSchema.safeParse(c); return p.success ? [p.data] : []; }),
    }];
  });
  const policyName = str(pick(raw, "policyName", "policy", "policyId"));
  const policyVersion = str(pick(raw, "policyVersion", "policy_version"));
  return {
    id: str(pick(raw, "id")) ?? `decision-${scan.id}`,
    scanId: scan.id,
    result,
    policyLabel: [policyName, policyVersion ? `v${policyVersion}` : null].filter(Boolean).join(" ") || "backend policy",
    decidedAt: date(pick(raw, "decidedAt", "timestamp")) ?? scan.completedAt ?? new Date().toISOString(),
    triggeredRules,
    reasons: stringList(pick(raw, "reasons", "reason")),
    warnings: stringList(pick(raw, "warnings")),
  };
}

async function getDecision(scanId: string): Promise<ReleaseDecision> {
  // TODO(confirm with backend): decision is assumed to be embedded in GET /runs/{id}.
  const { scan, decision } = await fetchRun(scanId);
  if (scan.status === "queued" || scan.status === "running") {
    throw new ApiError(409, "Scan not completed", `Scan ${scanId} is ${scan.status}; no decision exists yet.`);
  }
  if (scan.status === "cancelled") throw new ApiError(409, "Scan cancelled", `Scan ${scanId} was cancelled and has no decision.`);
  if (scan.status === "failed") throw new ApiError(409, "Scan failed", scan.errorReason ?? `Scan ${scanId} failed and produced no decision.`);
  const mapped = mapDecision(toCamel(decision), scan);
  if (!mapped) {
    throw new ApiError(571, "Decision unavailable", "The backend returned no recognisable GO / NO-GO decision for this run. The gate fails closed: this is not an approval.");
  }
  return mapped;
}

/* ---------------- coverage ---------------- */

async function getCoverage(scanId: string): Promise<CoverageReport> {
  // TODO(confirm with backend): GET /runs/{id}/coverage response shape.
  const raw = await request<unknown>(`/runs/${encodeURIComponent(scanId)}/coverage`);
  const camel = toCamel(raw);
  let entries: unknown[] = [];
  if (Array.isArray(camel)) entries = camel;
  else if (isObj(camel)) {
    const bucket = pick(camel, "controls", "categories", "matrix", "items", "coverage");
    if (Array.isArray(bucket)) entries = bucket;
    else if (isObj(bucket)) {
      entries = Object.entries(bucket).map(([key, value]) => (isObj(value) ? { control: value.control ?? key, ...value } : { control: key, status: value }));
    }
  }

  // Test rows that carry only a test id are completed from the stored findings.
  const findings = await listFindings(scanId).catch(() => [] as Finding[]);
  const recognised = new Map<string, CoverageCategory>();
  for (const entry of entries) {
    const o = camelled(entry);
    if (!o) continue;
    const controlParsed = controlSchema.safeParse(pick(o, "control", "id", "category"));
    if (!controlParsed.success) continue;
    const info = CONTROL_CATALOG.find((c) => c.id === controlParsed.data);
    if (!info) continue;
    const statusParsed = coverageStatusSchema.safeParse(pick(o, "status"));
    const status: CoverageStatus = statusParsed.success ? statusParsed.data : "not_tested";
    const tests = listOf(pick(o, "tests", "testIds", "results")).flatMap((t) => {
      const to = camelled(t);
      const testId = to ? str(pick(to, "testId", "test", "id")) : str(t);
      if (!testId) return [];
      const hit = findings.find((f) => f.testId === testId);
      const statusParsed = findingStatusSchema.safeParse(to ? pick(to, "status") : undefined);
      return [{
        testId,
        status: statusParsed.success ? statusParsed.data : (hit?.status ?? "not_tested"),
        endpoint: str(pick(to ?? {}, "endpoint")) ?? hit?.endpoint ?? "",
        findingId: hit?.id,
      }];
    });
    const reason = str(pick(o, "reason", "note", "why"));
    recognised.set(info.id, {
      control: info.id,
      framework: info.framework,
      name: info.name,
      status,
      tests,
      reason: reason ?? (status === "not_tested" ? "Reported as not tested by the backend." : null),
      reviewRequired: info.reviewRequired,
    });
  }
  if (recognised.size === 0) {
    // Coverage rows can drift from the frontend catalog. Rebuild the matrix
    // from stored findings instead of crashing the overview on an unknown id.
    for (const info of CONTROL_CATALOG) {
      const controlFindings = findings.filter((f) => f.control === info.id);
      if (controlFindings.length === 0) continue;
      const status: CoverageStatus = controlFindings.some((f) => f.status === "failed")
        ? "failed"
        : controlFindings.some((f) => f.status === "passed")
          ? "passed"
          : controlFindings.some((f) => f.status === "error")
            ? "partial"
            : "not_tested";
      recognised.set(info.id, {
        control: info.id,
        framework: info.framework,
        name: info.name,
        status,
        tests: controlFindings.map((f) => ({ testId: f.testId, status: f.status, endpoint: f.endpoint, findingId: f.id })),
        reason: "Coverage rebuilt from stored findings because backend coverage rows were not recognisable.",
        reviewRequired: info.reviewRequired,
      });
    }
  }
  if (recognised.size === 0) {
    throw new ContractViolationError("GET /runs/{id}/coverage has no recognisable control rows and no findings to rebuild from.");
  }
  const categories = CONTROL_CATALOG.map(
    (info): CoverageCategory =>
      recognised.get(info.id) ?? {
        control: info.id,
        framework: info.framework,
        name: info.name,
        status: "not_tested",
        tests: [],
        reason: "Not reported by the backend coverage matrix.",
        reviewRequired: info.reviewRequired,
      },
  );
  const count = (s: CoverageStatus) => categories.filter((c) => c.status === s).length;
  return {
    scanId,
    categories,
    executedCount: count("passed") + count("failed") + count("partial"),
    totalControls: categories.length,
    summary: `${count("passed") + count("failed") + count("partial")} of ${categories.length} controls executed (${count("passed")} passed, ${count("failed")} failed, ${count("partial")} partial); ${count("not_tested")} not tested.`,
  };
}

/* ---------------- comparison ---------------- */

/** Read a backend diff when it has the expected fixed / still_open / new keys. */
function mapDiff(raw: unknown, fa: Finding[], fb: Finding[]): ComparisonEntry[] | null {
  const c = camelled(raw);
  if (!c) return null;
  const idsOf = (v: unknown): string[] | null =>
    v === undefined ? null : listOf(v).map((x) => (isObj(toCamel(x)) ? str(pick(toCamel(x) as Obj, "id")) : str(x)) ?? "").filter(Boolean);
  const fixed = idsOf(pick(c, "fixed", "resolved"));
  const stillOpen = idsOf(pick(c, "stillOpen", "persistent", "open"));
  const added = idsOf(pick(c, "new", "newlyIntroduced"));
  const reopened = idsOf(pick(c, "reopened"));
  if (fixed === null && stillOpen === null && added === null) return null;
  const byA = new Map(fa.map((f) => [f.id, f] as const));
  const byB = new Map(fb.map((f) => [f.id, f] as const));
  const counterpart = (f: Finding, pool: Finding[]) => pool.find((x) => keyOf(x) === keyOf(f)) ?? null;
  const entries: ComparisonEntry[] = [];
  for (const id of fixed ?? []) { const b = byA.get(id); const cnd = b && counterpart(b, fb); if (b && cnd?.status === "passed") entries.push({ resolution: "resolved", baseline: b, candidate: null }); }
  for (const id of stillOpen ?? []) { const b = byA.get(id); const cnd = b && counterpart(b, fb); if (b && cnd?.status === "failed") entries.push({ resolution: "persistent", baseline: b, candidate: cnd }); }
  for (const id of added ?? []) { const cnd = byB.get(id); if (cnd) entries.push({ resolution: "new", baseline: null, candidate: cnd }); }
  for (const id of reopened ?? []) { const cnd = byB.get(id); if (cnd) entries.push({ resolution: "reopened", baseline: null, candidate: cnd }); }
  return entries;
}

async function getComparison(baselineScanId: string, candidateScanId: string): Promise<ComparisonResult> {
  // TODO(confirm with backend): GET /runs/{a}/diff/{b} response shape.
  const [scanA, fa, fb] = await Promise.all([getScan(baselineScanId), listFindings(baselineScanId), listFindings(candidateScanId)]);
  const prior = scanA.linkedScanId ? await listFindings(scanA.linkedScanId).catch(() => []) : [];
  const fallback: ComparisonResult = { comparison: buildComparison(baselineScanId, fa, candidateScanId, fb, prior), source: "client" };
  let raw: unknown;
  try {
    raw = await request<unknown>(`/runs/${encodeURIComponent(baselineScanId)}/diff/${encodeURIComponent(candidateScanId)}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 0) throw e; // backend unreachable — surface it
    return fallback;
  }
  const entries = mapDiff(raw, fa, fb);
  if (!entries) return fallback;
  const diffObj = camelled(raw);
  const narration = diffObj ? str(pick(diffObj, "narration")) ?? undefined : undefined;
  const narrationAiGenerated = diffObj ? pick(diffObj, "narrationAiGenerated") === true : false;
  return {
    comparison: { ...buildComparison(baselineScanId, fa, candidateScanId, fb, prior), findings: entries },
    source: "backend",
    narration,
    narrationAiGenerated,
  };
}

/* ---------------- projects ---------------- */

function mapProject(raw: unknown, id: string): Project {
  const c = camelled(raw);
  if (!c) throw new ContractViolationError(`GET /projects/${id} did not return an object.`);
  const meta = readProjectMeta()[id] ?? emptyProjectMeta();
  const body = isObj(c.project) ? c.project : c;
  const envRaw = str(pick(body, "environment"))?.toLowerCase();
  const environment = envRaw === "sandbox" || envRaw === "staging" || envRaw === "production-model" ? envRaw : null;
  return {
    id: str(body.id) ?? id,
    name: str(pick(body, "name", "projectName", "title")) ?? id,
    description: str(pick(body, "description")),
    environment,
    owner: meta.owner ?? str(pick(body, "owner")),
    targetUrl: str(pick(body, "baseUrl", "targetUrl")) ?? "",
    releases: meta.releases,
    createdAt: meta.createdAt,
    archived: meta.archived,
  };
}

async function getProject(id: string): Promise<Project> {
  return mapProject(await request<unknown>(`/projects/${encodeURIComponent(id)}`), id);
}

async function listProjects(): Promise<ProjectList> {
  const raw = await request<unknown>("/projects");
  const camel = toCamel(raw);
  const items = Array.isArray(camel) ? camel : isObj(camel) ? listOf(pick(camel, "projects", "items")) : [];
  const projects: Project[] = [];
  const failed: ProjectList["failed"] = [];
  for (const item of items) {
    const o = camelled(item);
    const id = o ? str(pick(o, "id", "projectId")) : null;
    if (!id) continue;
    try {
      projects.push(mapProject(item, id));
    } catch (e) {
      failed.push({ id, title: e instanceof ApiError ? e.title : "Could not load project" });
    }
  }
  return { projects, failed };
}

// TODO(confirm with backend): POST /projects body shape.
async function createProject(input: CreateProjectInput): Promise<Project> {
  if (!input.authorizationConfirmed) {
    throw new ApiError(422, "Authorisation not confirmed", "Confirm that you are authorised to test this target.");
  }
  let spec: unknown = null;
  if (input.specText) {
    try {
      spec = JSON.parse(input.specText);
    } catch {
      spec = input.specText; // YAML text — the backend parses it
    }
  }
  const raw = await request<unknown>("/projects", {
    method: "POST",
    body: {
      name: input.name,
      base_url: input.baseUrl,
      spec,
      credentials: input.credentials ?? {},
      authorized: true,
    },
  });
  const c = camelled(raw);
  const id = c ? str(pick(c, "id", "projectId")) : null;
  if (!id) throw new ContractViolationError("POST /projects response does not contain a project id.");
  updateProjectMeta(id, {
    owner: input.owner,
    specText: input.specText,
    specFilename: input.specFilename,
    createdAt: new Date().toISOString(),
    releases: [{ id: `rel_${Date.now().toString(36)}`, projectId: id, version: "v1.0.0", createdAt: new Date().toISOString() }],
  });
  return getProject(id);
}

async function addReleaseLabel(projectId: string, version: string): Promise<Release> {
  const release: Release = { id: `rel_${Date.now().toString(36)}`, projectId, version: version.trim(), createdAt: new Date().toISOString() };
  updateProjectMeta(projectId, (meta) => ({ ...meta, releases: [...meta.releases, release] }));
  return release;
}

async function archiveProject(projectId: string): Promise<void> {
  updateProjectMeta(projectId, { archived: true });
}

async function getSpec(projectId: string): Promise<string | null> {
  return readProjectMeta()[projectId]?.specText ?? null;
}

async function createPlan(projectId: string): Promise<ProjectPlanResult> {
  const raw = await request<unknown>(`/projects/${encodeURIComponent(projectId)}/plan`, { method: "POST" });
  const body = camelled(raw);
  const items = body ? listOf(pick(body, "tests", "plannedTests", "plan")) : [];
  return {
    projectId,
    source: body && pick(body, "source") === "ai" ? "ai" : "fallback",
    note: body ? str(pick(body, "note")) : null,
    tests: mapPlannedTestList(items),
  };
}

/* ---------------- inventory, reports, policy ---------------- */

async function getInventory(scanId: string): Promise<ApiEndpoint[]> {
  const [scan, findings] = await Promise.all([getScan(scanId), listFindings(scanId)]);
  const spec = scan.projectId ? await getSpec(scan.projectId) : null;
  return buildInventory(summariseSpec(spec).paths, findings);
}

async function getAttackPaths(scanId: string): Promise<AttackPathPayload> {
  const raw = await request<unknown>(`/runs/${encodeURIComponent(scanId)}/attack-paths`);
  const body = camelled(raw);
  if (!body) throw new ContractViolationError("GET /runs/{id}/attack-paths did not return an object.");
  return {
    runId: str(pick(body, "runId")) ?? scanId,
    generatedAt: str(pick(body, "generatedAt")) ?? new Date().toISOString(),
    summary: (pick(body, "summary") as AttackPathPayload["summary"]) ?? {
      failedFindings: 0,
      totalPaths: 0,
      confirmedComponentPaths: 0,
      potentialPaths: 0,
      highestRisk: "Low",
      note: "No attack-path summary was returned.",
    },
    nodes: listOf(pick(body, "nodes")) as AttackPathPayload["nodes"],
    edges: listOf(pick(body, "edges")) as AttackPathPayload["edges"],
    paths: listOf(pick(body, "paths")) as AttackPathPayload["paths"],
    relationships: listOf(pick(body, "relationships")) as AttackPathPayload["relationships"],
  };
}

async function getReportUrl(scanId: string, fmt: "html" | "pdf"): Promise<string | null> {
  return `${apiBaseUrl()}/runs/${encodeURIComponent(scanId)}/report?fmt=${fmt}`;
}

async function getRunSummary(scanId: string): Promise<RunSummaryResult> {
  const raw = await request<unknown>(`/runs/${encodeURIComponent(scanId)}/summary`);
  const body = camelled(raw);
  const summary = body ? str(pick(body, "summary")) : null;
  if (!summary) throw new ContractViolationError("GET /runs/{id}/summary did not return a summary.");
  return {
    summary,
    aiGenerated: body ? pick(body, "aiGenerated") === true : false,
  };
}

async function getPolicy(): Promise<PolicyDoc> {
  return makePolicyDoc(await request<string>("/policy", { asText: true }), "backend");
}

async function updatePolicy(rawJson: string): Promise<PolicyDoc> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new ApiError(422, "Invalid JSON", "The policy must be a valid JSON document.");
  }
  return makePolicyDoc(await request<string>("/policy", { method: "PUT", body: parsed, asText: true }), "backend");
}

/* ---------------- AI analyst ---------------- */

async function chat(question: string, context: ChatContext, history: ChatMessage[]): Promise<ChatAnswer> {
  // TODO(confirm with backend): POST /chat request and response shape.
  if (!context.scanId || !/^\d+$/.test(context.scanId)) {
    throw new ApiError(422, "No scan selected", "Select a completed scan before asking the analyst.");
  }
  const runIdValue = Number(context.scanId);
  const raw = await request<unknown>("/chat", {
    method: "POST",
    body: {
      question,
      run_id: runIdValue,
      finding_id: context.findingId,
      history: history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    },
  });
  const c = camelled(raw);
  const content = c ? str(pick(c, "answer", "content", "reply", "message")) : null;
  if (!content) throw new ContractViolationError("POST /chat response has no answer text.");
  const cited = listOf(c && pick(c, "citedFindingIds", "citations", "citedFindings", "findingIds")).map((x) => (isObj(toCamel(x)) ? str(pick(toCamel(x) as Obj, "id")) : str(x)) ?? "");
  const mentioned = content.match(/\bF-\d+\b/g) ?? [];
  const aiGenerated = c ? pick(c, "aiGenerated") === true : false;
  const fallbackFlag = !aiGenerated || (c ? pick(c, "templateFallback", "fallback") === true : false);
  const answer = chatAnswerSchema.safeParse({
    content,
    citedFindingIds: [...new Set([...cited, ...mentioned])].filter((id) => /^F-\d+$/.test(id)),
    aiGenerated: aiGenerated && !fallbackFlag,
    templateFallback: fallbackFlag,
  });
  if (!answer.success) throw new ContractViolationError("POST /chat response failed validation.");
  return answer.data;
}

/* ---------------- health + unconfirmed ---------------- */

async function getHealth(): Promise<HealthStatus> {
  const raw = camelled(await request<unknown>("/health"));
  const aiAvailableRaw = raw ? pick(raw, "aiAvailable") : undefined;
  return {
    status: "ok",
    version: raw ? str(pick(raw, "version")) : null,
    aiEnabled: raw ? pick(raw, "aiEnabled") === true : null,
    aiProvider: raw ? str(pick(raw, "aiProvider")) : null,
    aiModel: raw ? str(pick(raw, "aiModel", "modelUsed")) : null,
    aiAvailable: typeof aiAvailableRaw === "boolean" ? aiAvailableRaw : null,
    aiConfigError: raw ? str(pick(raw, "aiConfigError")) : null,
    aiLastError: raw ? str(pick(raw, "aiLastError", "error")) : null,
    aiCheckedAt: raw ? date(pick(raw, "aiCheckedAt", "checkedAt")) : null,
    engineAvailable: raw ? pick(raw, "engineAvailable") === true : null,
    source: "backend /health",
  };
}

async function testAi(): Promise<AiTestResult> {
  const raw = camelled(await request<unknown>("/ai/test", { method: "POST" }));
  return {
    ok: raw ? pick(raw, "ok") === true : false,
    provider: raw ? str(pick(raw, "provider", "aiProvider")) : null,
    model: raw ? str(pick(raw, "model", "modelUsed", "aiModel")) : null,
    error: raw ? str(pick(raw, "error", "aiLastError", "aiConfigError")) : "AI test returned no result",
    checkedAt: raw ? date(pick(raw, "checkedAt", "aiCheckedAt")) : null,
  };
}

export const backendApi: AssurixApi = {
  mode: "backend",
  getHealth,
  testAi,
  listProjects,
  getProject,
  createProject,
  addReleaseLabel,
  archiveProject,
  getSpec,
  createPlan,
  listScans,
  getScan,
  createScan,
  cancelScan,
  getPlannedTests,
  listLogs,
  listFindings,
  listEvidence,
  getCoverage,
  getDecision,
  getComparison,
  getInventory,
  getAttackPaths,
  getReportUrl,
  getRunSummary,
  getPolicy,
  updatePolicy,
  chat,
  listNotifications,
  markNotificationRead,
};
