/**
 * SYNTHETIC FIXTURE dataset behind DEMO MODE (spec §6).
 *
 * The story mirrors what the real platform does against its own vulnerable
 * demo app (project brief §13), so a rehearsed demo matches the real run:
 *   v2.4.0 (vulnerable build)  -> scan S-101 -> NO-GO with evidence
 *   v2.4.1 (fixed build)       -> retest S-102 -> GO
 * plus an earlier v2.3.9 scan (S-100, GO with warnings) so "persistent" and
 * "new" findings can be walked through.
 *
 * Only the engine's eight core templates appear here. There is deliberately
 * NO dependency finding: engine v1 has no dependency module, and demo data
 * must not show a capability the platform does not have.
 *
 * Every record derived from this file is synthetic. The UI tags it
 * "SYNTHETIC FIXTURE" wherever it renders.
 */
import { TEST_BY_ID, TEST_ORDER } from "@/data/catalog";
import { deriveFinding } from "@/services/normalize";
import type {
  Finding,
  NotificationItem,
  PlannedTest,
  Project,
  Release,
  Scan,
  ScanProfile,
} from "@/types";

export const DEMO_TARGET = "http://localhost:8300";
export const DEMO_PROJECT_ID = "proj_merchantpay";

/** Mirrors assurix/policy.json as read on 2026-11-25. */
export const FIXTURE_POLICY_JSON =
  '{\n  "block_on": ["Critical", "High"],\n  "require_scan_complete": true,\n  "fail_on_errors": true\n}';

/* ------------------------------------------------------------------ */
/* Test seeds: one request, a failing and a passing exchange           */
/* ------------------------------------------------------------------ */

interface Exchange {
  status: number;
  text: string;
  headers?: Record<string, string>;
  body?: string | null;
}

interface Outcome {
  title: string;
  exchange: Exchange;
}

interface Seed {
  testId: string;
  endpoint: string;
  request: { method: string; path: string; auth: "none" | "normal" | "admin"; body?: string };
  fail: Outcome;
  pass: Outcome;
  remediation: string;
}

const JSON_HEADERS = { "content-type": "application/json" };

const SEEDS: Seed[] = [
  {
    testId: "bola_swap_id",
    endpoint: "GET /transactions/{id}",
    request: { method: "GET", path: "/transactions/1042", auth: "normal" },
    fail: {
      title: "BOLA: merchant M-99042 can read transaction 1042 owned by M-98117",
      exchange: {
        status: 200,
        text: "OK",
        body: '{"transaction_id":"1042","merchant_id":"M-98117","amount":1250.00,"currency":"USD","status":"settled","card_last4":"[REDACTED]","created_at":"2026-11-24T18:22:31Z"}',
      },
    },
    pass: {
      title: "Object-ID swap rejected: a non-owned transaction returns 404",
      exchange: { status: 404, text: "Not Found", body: '{"detail":"transaction not found"}' },
    },
    remediation:
      "Scope the object lookup by the authenticated merchant (e.g. WHERE merchant_id = :current_user) and return 404 for objects the caller does not own.",
  },
  {
    testId: "bfla_role_swap",
    endpoint: "POST /admin/users",
    request: {
      method: "POST",
      path: "/admin/users",
      auth: "normal",
      body: '{"email":"ops@example.com","role":"admin"}',
    },
    fail: {
      title: "BFLA: a normal merchant token created an administrator user",
      exchange: { status: 201, text: "Created", body: '{"id":"usr_771","email":"ops@example.com","role":"admin"}' },
    },
    pass: {
      title: "Admin function rejected a merchant token (403)",
      exchange: { status: 403, text: "Forbidden", body: '{"detail":"administrator role required"}' },
    },
    remediation: "Enforce role checks on every /admin route through a shared authorization dependency; deny by default.",
  },
  {
    testId: "auth_missing_token",
    endpoint: "GET /transactions",
    request: { method: "GET", path: "/transactions", auth: "none" },
    fail: {
      title: "Missing token accepted on GET /transactions",
      exchange: {
        status: 200,
        text: "OK",
        body: '{"items":[{"transaction_id":"1041","merchant_id":"M-99042","amount":49.90,"currency":"USD","status":"settled"}]}',
      },
    },
    pass: {
      title: "Unauthenticated request rejected (401)",
      exchange: { status: 401, text: "Unauthorized", body: '{"detail":"missing token"}' },
    },
    remediation: "Require a valid token on every protected route; reject missing or invalid tokens with 401.",
  },
  {
    testId: "rate_limit_burst",
    endpoint: "POST /auth/login",
    request: {
      method: "POST",
      path: "/auth/login",
      auth: "none",
      body: '{"username":"merchant@example.com","password":"[REDACTED]"}',
    },
    fail: {
      title: "No rate limiting on login: 30 attempts, zero 429 responses",
      exchange: { status: 401, text: "Unauthorized", body: '{"detail":"invalid credentials"}' },
    },
    pass: {
      title: "Login rate limit enforced (429 after repeated attempts)",
      exchange: { status: 429, text: "Too Many Requests", headers: { ...JSON_HEADERS, "retry-after": "30" }, body: '{"detail":"too many attempts"}' },
    },
    remediation: "Add per-account and per-IP rate limits with back-off on /auth/login and alert on bursts.",
  },
  {
    testId: "mass_assignment",
    endpoint: "PATCH /profile",
    request: {
      method: "PATCH",
      path: "/profile",
      auth: "normal",
      body: '{"display_name":"Merchant A","role":"admin","is_admin":true}',
    },
    fail: {
      title: "Mass assignment: role and is_admin accepted by PATCH /profile",
      exchange: { status: 200, text: "OK", body: '{"display_name":"Merchant A","role":"admin","is_admin":true}' },
    },
    pass: {
      title: "Privileged properties rejected on profile update",
      exchange: { status: 400, text: "Bad Request", body: '{"detail":"unknown field: role"}' },
    },
    remediation: "Bind request bodies to an allow-listed schema; never copy raw input onto the domain model.",
  },
  {
    testId: "injection_probe",
    endpoint: "GET /search?q=",
    request: { method: "GET", path: "/search?q=%3Csvg%2Fonload%3Dassurix-probe%3E", auth: "normal" },
    fail: {
      title: "Reflected XSS: /search reflects the q parameter unescaped",
      exchange: {
        status: 200,
        text: "OK",
        headers: { "content-type": "text/html; charset=utf-8" },
        body: '<div class="results">No matches for "<svg/onload=assurix-probe>"</div>',
      },
    },
    pass: {
      title: "Search marker reflected HTML-escaped",
      exchange: {
        status: 200,
        text: "OK",
        headers: { "content-type": "text/html; charset=utf-8" },
        body: '<div class="results">No matches for "&lt;svg/onload=assurix-probe&gt;"</div>',
      },
    },
    remediation: "Escape reflected values by output context and set a strict Content-Security-Policy.",
  },
  {
    testId: "security_headers",
    endpoint: "GET /",
    request: { method: "GET", path: "/", auth: "none" },
    fail: {
      title: "Missing HSTS, CSP and X-Content-Type-Options; CORS allows any origin",
      exchange: {
        status: 200,
        text: "OK",
        headers: { "content-type": "text/html; charset=utf-8", "access-control-allow-origin": "*" },
        body: null,
      },
    },
    pass: {
      title: "Security headers present; CORS restricted to a trusted origin",
      exchange: {
        status: 200,
        text: "OK",
        headers: {
          "content-type": "text/html; charset=utf-8",
          "strict-transport-security": "max-age=63072000; includeSubDomains",
          "content-security-policy": "default-src 'self'",
          "x-content-type-options": "nosniff",
          "access-control-allow-origin": "https://portal.example.com",
        },
        body: null,
      },
    },
    remediation: "Set HSTS, CSP and X-Content-Type-Options on every response and enumerate trusted CORS origins.",
  },
  {
    testId: "undocumented_endpoint",
    endpoint: "GET /debug/config",
    request: { method: "GET", path: "/debug/config", auth: "none" },
    fail: {
      title: "Undocumented endpoint GET /debug/config exposes configuration",
      exchange: {
        status: 200,
        text: "OK",
        body: '{"db_dsn":"postgres://[REDACTED]@db:5432/merchantpay","features":{"instant_refund":true,"debug_toolbar":true}}',
      },
    },
    pass: {
      title: "Undocumented paths return 404",
      exchange: { status: 404, text: "Not Found", body: '{"detail":"Not Found"}' },
    },
    remediation: "Remove debug routes from release builds and fail CI when an observed route is missing from the inventory.",
  },
];

const SEEDS_BY_ID = new Map(SEEDS.map((s) => [s.testId, s] as const));

export function seedFor(testId: string): Seed | undefined {
  return SEEDS_BY_ID.get(testId);
}

/** Which tests fail on each demo build. */
const FAILS = {
  vulnerable: ["bola_swap_id", "bfla_role_swap", "rate_limit_burst", "mass_assignment", "injection_probe", "security_headers", "undocumented_endpoint"],
  partial: ["security_headers", "undocumented_endpoint"],
  fixed: [],
} as const;

export type Variant = keyof typeof FAILS;

/* ------------------------------------------------------------------ */
/* Project + releases                                                  */
/* ------------------------------------------------------------------ */

export const RELEASES: Release[] = [
  { id: "rel_239", projectId: DEMO_PROJECT_ID, version: "v2.3.9", createdAt: "2026-11-14T10:00:00Z" },
  { id: "rel_240", projectId: DEMO_PROJECT_ID, version: "v2.4.0", createdAt: "2026-11-20T10:00:00Z" },
  { id: "rel_241", projectId: DEMO_PROJECT_ID, version: "v2.4.1", createdAt: "2026-11-25T08:30:00Z" },
];

/** Which build a release maps to in the simulation. Unknown releases count as vulnerable. */
export function variantForRelease(releaseId: string | null | undefined): Variant {
  if (releaseId === "rel_241") return "fixed";
  if (releaseId === "rel_239") return "partial";
  return "vulnerable";
}

export const FIXTURE_PROJECT: Project = {
  id: DEMO_PROJECT_ID,
  name: "MerchantPay Portal",
  description: "Card-not-present merchant checkout, settlement and refund API.",
  environment: "sandbox",
  owner: "Release Engineering",
  targetUrl: DEMO_TARGET,
  releases: RELEASES,
  createdAt: "2026-11-04T08:00:00Z",
  archived: false,
};

/* ------------------------------------------------------------------ */
/* Findings                                                            */
/* ------------------------------------------------------------------ */

function findingFor(seed: Seed, scanId: string, id: string, outcome: "fail" | "pass", at: string): Finding {
  const result = seed[outcome];
  const failed = outcome === "fail";
  const template = TEST_BY_ID[seed.testId];
  return deriveFinding({
    id,
    runId: scanId,
    control: template.controls[0],
    testId: seed.testId,
    endpoint: seed.endpoint,
    status: failed ? "failed" : "passed",
    severity: failed ? template.severity : "Info",
    title: result.title,
    remediation: failed ? seed.remediation : "No action required — the control held in this run.",
    request: {
      method: seed.request.method,
      url: DEMO_TARGET + seed.request.path,
      headers: {
        Host: "localhost:8300",
        ...(seed.request.auth !== "none" ? { Authorization: "Bearer [REDACTED]" } : {}),
        ...(seed.request.body ? { "Content-Type": "application/json" } : {}),
        Accept: "*/*",
      },
      body: seed.request.body ?? null,
    },
    response: {
      status: result.exchange.status,
      statusText: result.exchange.text,
      headers: result.exchange.headers ?? JSON_HEADERS,
      body: result.exchange.body ?? null,
    },
    timestamp: at,
  });
}

/** The eight test results of a scan on the given build. */
export function buildResults(scanId: string, variant: Variant, firstFinding: number, startedAt: string): Finding[] {
  const start = Date.parse(startedAt);
  return TEST_ORDER.map((testId, i) => {
    const seed = SEEDS_BY_ID.get(testId)!;
    const outcome = (FAILS[variant] as readonly string[]).includes(testId) ? "fail" : "pass";
    return findingFor(seed, scanId, `F-${firstFinding + i}`, outcome, new Date(start + 3000 + i * 14000).toISOString());
  });
}

/* ------------------------------------------------------------------ */
/* Fixture scans                                                       */
/* ------------------------------------------------------------------ */

export interface ScanSeed {
  id: string;
  release: Release;
  profile: ScanProfile;
  linkedScanId: string | null;
  createdAt: string;
  startedAt: string;
  completedAt: string;
  variant: Variant;
  firstFinding: number;
}

export const SCAN_SEEDS: ScanSeed[] = [
  { id: "S-100", release: RELEASES[0], profile: "full", linkedScanId: null, createdAt: "2026-11-20T14:02:11Z", startedAt: "2026-11-20T14:02:14Z", completedAt: "2026-11-20T14:04:40Z", variant: "partial", firstFinding: 1 },
  { id: "S-101", release: RELEASES[1], profile: "full", linkedScanId: null, createdAt: "2026-11-25T09:11:57Z", startedAt: "2026-11-25T09:12:04Z", completedAt: "2026-11-25T09:15:38Z", variant: "vulnerable", firstFinding: 9 },
  { id: "S-102", release: RELEASES[2], profile: "retest", linkedScanId: "S-101", createdAt: "2026-11-25T11:02:04Z", startedAt: "2026-11-25T11:02:11Z", completedAt: "2026-11-25T11:05:12Z", variant: "fixed", firstFinding: 17 },
];

export function makeScan(seed: ScanSeed): Scan {
  return {
    id: seed.id,
    projectId: DEMO_PROJECT_ID,
    releaseId: seed.release.id,
    releaseVersion: seed.release.version,
    profile: seed.profile,
    modules: ["web", "api"],
    status: "completed",
    baseUrl: DEMO_TARGET,
    policyId: "policy",
    linkedScanId: seed.linkedScanId,
    startedAt: seed.startedAt,
    completedAt: seed.completedAt,
    durationMs: Date.parse(seed.completedAt) - Date.parse(seed.startedAt),
    progress: null,
    errorReason: null,
    createdAt: seed.createdAt,
  };
}

/* ------------------------------------------------------------------ */
/* Logs                                                                */
/* ------------------------------------------------------------------ */

const clock = (iso: string): string => iso.slice(11, 19);

function requestLabel(f: Finding): string {
  if (!f.request) return f.endpoint;
  let path = f.endpoint;
  try {
    path = `${f.request.method} ${new URL(f.request.url).pathname}`;
  } catch {
    path = `${f.request.method} ${f.request.url}`;
  }
  return path;
}

export function logPreamble(scan: Scan): string[] {
  const t = clock(scan.startedAt ?? scan.createdAt);
  return [
    `[${t}] run accepted — ${scan.id} (${scan.profile ?? "unknown"} profile; modules: ${scan.modules.join(", ") || "n/a"})`,
    `[${t}] engine: host allowlist verified — ${scan.baseUrl ?? "target"} is an authorised target`,
    `[${t}] credentials: approved set merchant_normal / merchant_admin — tokens acquired [REDACTED]`,
    `[${t}] planner: 13 tests proposed from the OpenAPI spec; 2 dropped (not in spec); baseline tests always run`,
  ];
}

export function logResultLine(f: Finding): string {
  const suffix = f.status === "failed" ? ` (${f.id})` : "";
  return `[${clock(f.timestamp)}] ${f.testId} ${requestLabel(f)} -> ${f.response?.status ?? "—"} -> ${f.status.toUpperCase()}${suffix}`;
}

export function logDecisionLine(decision: { decidedAt: string; result: "approved" | "blocked"; triggeredRules: { id: string }[] }): string {
  const rules = decision.triggeredRules.map((r) => r.id).join(", ");
  return `[${clock(decision.decidedAt)}] release rule: ${decision.result === "blocked" ? "NO-GO" : "GO"} — ${rules ? `${rules} triggered` : "no blocking rule triggered"}`;
}

/** Synthetic burst log shown as engine-log evidence for the rate-limit test. */
export const RATE_LIMIT_LOG = [
  "rate_limit_burst: window open — 30 attempts / 10s, stop-on-429, 5s per-request timeout",
  "attempt 01 POST /auth/login -> 401",
  "attempt 05 POST /auth/login -> 401",
  "attempt 10 POST /auth/login -> 401",
  "attempt 20 POST /auth/login -> 401",
  "attempt 30 POST /auth/login -> 401",
  "rate_limit_burst: window closed — 429 count = 0, Retry-After absent -> FAILED",
  "credentials in every attempt were masked before storage",
].join("\n");

/* ------------------------------------------------------------------ */
/* Plan, spec, notifications                                           */
/* ------------------------------------------------------------------ */

export const PLANNED_TESTS: PlannedTest[] = [
  { testId: "auth_missing_token", endpoint: "GET /transactions", control: "API2", reason: "Baseline — always runs.", source: "baseline" },
  { testId: "security_headers", endpoint: "GET /", control: "A02", reason: "Baseline — always runs.", source: "baseline" },
  { testId: "undocumented_endpoint", endpoint: "/v1, /debug and other paths absent from the spec", control: "API9", reason: "Baseline — always runs.", source: "baseline" },
  { testId: "bola_swap_id", endpoint: "GET /transactions/{id}", control: "API1", reason: "Path parameter identifies an object owned by a merchant.", source: "ai_plan" },
  { testId: "bfla_role_swap", endpoint: "POST /admin/users", control: "API5", reason: "Admin-prefixed route with a restricted role.", source: "ai_plan" },
  { testId: "rate_limit_burst", endpoint: "POST /auth/login", control: "API4", reason: "Credential endpoint with no documented throttling.", source: "ai_plan" },
  { testId: "mass_assignment", endpoint: "PATCH /profile", control: "API3", reason: "Writable object with user-controlled properties.", source: "ai_plan" },
  { testId: "injection_probe", endpoint: "GET /search", control: "A05", reason: "Free-text query parameter that may be reflected.", source: "ai_plan" },
];

export const PLAN_AUDIT = {
  proposed: 13,
  accepted: PLANNED_TESTS.length,
  dropped: [
    { endpoint: "DELETE /users/{id}", reason: "Not present in the OpenAPI spec — dropped by the hallucination guard." },
    { endpoint: "GET /admin/export", reason: "Not present in the OpenAPI spec — dropped by the hallucination guard." },
  ],
};

const SPEC_DOCUMENT = {
  openapi: "3.0.3",
  info: { title: "MerchantPay Portal API", version: "2.4.0" },
  "x-assurix-fixture": "SYNTHETIC FIXTURE — demo OpenAPI document",
  paths: {
    "/health": { get: { responses: { "200": { description: "OK" } } } },
    "/auth/login": { post: { responses: { "200": { description: "Session token" } } } },
    "/transactions": { get: { security: [{ bearerAuth: [] }], "x-roles": "merchant", responses: { "200": { description: "List" } } } },
    "/transactions/{id}": { get: { security: [{ bearerAuth: [] }], "x-roles": "merchant", responses: { "200": { description: "One transaction" } } } },
    "/payments": { post: { security: [{ bearerAuth: [] }], "x-roles": "merchant", responses: { "201": { description: "Created" } } } },
    "/refunds": { post: { security: [{ bearerAuth: [] }], "x-roles": ["merchant", "admin"], responses: { "201": { description: "Created" } } } },
    "/profile": { patch: { security: [{ bearerAuth: [] }], responses: { "200": { description: "Updated" } } } },
    "/search": { get: { security: [{ bearerAuth: [] }], responses: { "200": { description: "Results" } } } },
    "/admin/users": {
      get: { security: [{ bearerAuth: [] }], "x-roles": "admin", responses: { "200": { description: "List" } } },
      post: { security: [{ bearerAuth: [] }], "x-roles": "admin", responses: { "201": { description: "Created" } } },
    },
  },
  components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } },
};

export const FIXTURE_SPEC = JSON.stringify(SPEC_DOCUMENT, null, 2);

export const FIXTURE_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "n_1",
    kind: "retest_result",
    title: "Retest S-102: GO for v2.4.1",
    detail: "7 baseline failures fixed and verified. 1 warning: 11 controls were not tested in this scan.",
    createdAt: "2026-11-25T11:05:13Z",
    read: false,
    link: "/app/release-gate?scan=S-102",
  },
  {
    id: "n_2",
    kind: "release_blocked",
    title: "Release blocked: v2.4.0 (S-101)",
    detail: "2 Critical, 3 High, 2 Medium findings. Rules R1, R2 and R3 triggered.",
    createdAt: "2026-11-25T09:15:39Z",
    read: false,
    link: "/app/release-gate?scan=S-101",
  },
  {
    id: "n_3",
    kind: "scan_completed",
    title: "Scan S-100 completed: GO with warnings",
    detail: "v2.3.9 — 2 Medium findings below the blocking threshold.",
    createdAt: "2026-11-20T14:04:41Z",
    read: true,
    link: "/app/release-gate?scan=S-100",
  },
];
