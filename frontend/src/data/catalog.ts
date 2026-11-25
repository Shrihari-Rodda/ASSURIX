/**
 * Static OWASP + test-template catalogs.
 *
 * The template list mirrors the engine's template files (backend/engine/
 * templates: bola, bfla, auth, rate_limit, mass_assign, injection, headers,
 * inventory + logic.py for the stretch business-logic templates).
 *
 * ASSUMPTION: the per-template severity values below are the frontend's
 * assumed fixed mapping. The authoritative mapping lives in the engine; a
 * finding's severity is always taken from the backend record, and these
 * values are only shown as "template severity" reference.
 */
import type { ControlId, Framework, ScanModule, Severity } from "@/types";

export interface ControlInfo {
  id: ControlId;
  framework: Framework;
  name: string;
  description: string;
  /** True when the control cannot be fully verified black-box. */
  reviewRequired: boolean;
  /** Why an automated template does not cover it ("" when it is covered). */
  scopeNote: string;
}

export const CONTROL_CATALOG: ControlInfo[] = [
  { id: "A01", framework: "web2025", name: "Broken Access Control", description: "Users can act outside intended permissions.", reviewRequired: false, scopeNote: "" },
  { id: "A02", framework: "web2025", name: "Security Misconfiguration", description: "Insecure defaults, missing headers, verbose errors, open CORS.", reviewRequired: false, scopeNote: "" },
  { id: "A03", framework: "web2025", name: "Software Supply Chain Failures", description: "Vulnerable or unverified dependencies and build artifacts.", reviewRequired: true, scopeNote: "Supply-chain integrity needs an SBOM and dependency review — outside the black-box release test." },
  { id: "A04", framework: "web2025", name: "Cryptographic Failures", description: "Weak or missing cryptography, TLS and key management.", reviewRequired: true, scopeNote: "No cryptographic checks in engine v1; TLS and key management need manual review." },
  { id: "A05", framework: "web2025", name: "Injection", description: "SQL injection, XSS and other interpreter injection.", reviewRequired: false, scopeNote: "" },
  { id: "A06", framework: "web2025", name: "Insecure Design", description: "Missing or bypassable business-logic controls.", reviewRequired: false, scopeNote: "Business-logic templates are stretch items; insecure design also needs threat modelling." },
  { id: "A07", framework: "web2025", name: "Authentication Failures", description: "Credential stuffing, missing rate limits, weak session handling.", reviewRequired: false, scopeNote: "" },
  { id: "A08", framework: "web2025", name: "Software or Data Integrity Failures", description: "Unsigned updates, insecure deserialization, CI trust.", reviewRequired: true, scopeNote: "Integrity of builds and updates is outside black-box scope." },
  { id: "A09", framework: "web2025", name: "Security Logging & Alerting Failures", description: "Missing audit trail and alerting on security events.", reviewRequired: true, scopeNote: "Logging and alerting cannot be observed from outside — needs a log review." },
  { id: "A10", framework: "web2025", name: "Mishandling of Exceptional Conditions", description: "Verbose stack traces and fail-open behaviour.", reviewRequired: false, scopeNote: "Only verbose-error exposure is probed (security_headers template); other exceptional paths need manual review." },
  { id: "API1", framework: "api2023", name: "Broken Object Level Authorization", description: "Object IDs are not scoped to the authenticated user.", reviewRequired: false, scopeNote: "" },
  { id: "API2", framework: "api2023", name: "Broken Authentication", description: "Missing or weak authentication on API operations.", reviewRequired: false, scopeNote: "" },
  { id: "API3", framework: "api2023", name: "Broken Object Property Level Authorization", description: "Sensitive object properties accept mass assignment.", reviewRequired: false, scopeNote: "" },
  { id: "API4", framework: "api2023", name: "Unrestricted Resource Consumption", description: "No rate limits or bounded resource usage.", reviewRequired: false, scopeNote: "" },
  { id: "API5", framework: "api2023", name: "Broken Function Level Authorization", description: "Privileged functions reachable by normal users.", reviewRequired: false, scopeNote: "" },
  { id: "API6", framework: "api2023", name: "Unrestricted Access to Sensitive Business Flows", description: "Payment and transactional flows lack abuse protection.", reviewRequired: false, scopeNote: "Sensitive business-flow abuse tests are stretch items and were not run in this scan." },
  { id: "API7", framework: "api2023", name: "Server Side Request Forgery", description: "Server fetches attacker-controlled URLs.", reviewRequired: true, scopeNote: "SSRF needs a controlled callback target — not run against a release candidate." },
  { id: "API8", framework: "api2023", name: "Security Misconfiguration", description: "Verbose errors, open CORS and missing hardening on APIs.", reviewRequired: false, scopeNote: "" },
  { id: "API9", framework: "api2023", name: "Improper Inventory Management", description: "Undocumented or forgotten endpoints and versions.", reviewRequired: false, scopeNote: "" },
  { id: "API10", framework: "api2023", name: "Unsafe Consumption of APIs", description: "Trusting data from third-party APIs without validation.", reviewRequired: true, scopeNote: "Third-party API consumption is outside black-box scope." },
];

export const CONTROL_BY_ID: Record<ControlId, ControlInfo> = Object.fromEntries(
  CONTROL_CATALOG.map((c) => [c.id, c]),
) as Record<ControlId, ControlInfo>;

/** Controls the release rule treats as mandatory (project brief §6). */
export const MANDATORY_CONTROLS: readonly ControlId[] = ["A01", "API1", "API5", "A07", "API2"];

export interface TestTemplateInfo {
  id: string;
  name: string;
  /** ASSUMED fixed severity on failure — the engine's mapping is authoritative. */
  severity: Severity;
  /** [primary control, secondary control] */
  controls: ControlId[];
  method: string;
  expected: string;
  impact: string;
  stretch?: boolean;
}

export const TEST_CATALOG: TestTemplateInfo[] = [
  {
    id: "bola_swap_id",
    name: "BOLA — object ID swap",
    severity: "High",
    controls: ["API1", "A01"],
    method: "Authenticate as user A and request an object owned by user B by swapping the object ID.",
    expected: "403 or 404 — the object must never be returned to a non-owner.",
    impact: "Cross-tenant data exposure: one merchant can read another merchant's records by enumerating IDs.",
  },
  {
    id: "bfla_role_swap",
    name: "BFLA — role swap",
    severity: "Critical",
    controls: ["API5", "A01"],
    method: "Call an admin-only function with a normal (non-admin) token.",
    expected: "403 Forbidden for non-admin principals.",
    impact: "Privilege escalation: any authenticated user can perform administrator functions.",
  },
  {
    id: "auth_missing_token",
    name: "Missing token",
    severity: "High",
    controls: ["API2", "A07"],
    method: "Call a protected endpoint with no token, then with an invalid token.",
    expected: "401 or 403 — never a 2xx response.",
    impact: "Unauthenticated access to protected data or functions.",
  },
  {
    id: "rate_limit_burst",
    name: "Rate-limit burst",
    severity: "Medium",
    controls: ["API4", "A07"],
    method: "Send a bounded burst of login attempts (non-destructive; stops at the first 429).",
    expected: "429 Too Many Requests once the attempt threshold is exceeded.",
    impact: "Credential stuffing and brute force are not throttled.",
  },
  {
    id: "mass_assignment",
    name: "Mass assignment",
    severity: "High",
    controls: ["API3"],
    method: "Add privileged properties (role, is_admin) to a writable object body.",
    expected: "Unknown or protected properties are rejected or ignored.",
    impact: "Users can elevate their own privileges through ordinary updates.",
  },
  {
    id: "injection_probe",
    name: "Injection probe",
    severity: "Critical",
    controls: ["A05"],
    method: "Send harmless SQLi/XSS markers and inspect the response.",
    expected: "No database error text; reflected input is escaped.",
    impact: "Data breach through SQL injection, or script execution through reflected XSS.",
  },
  {
    id: "security_headers",
    name: "Security headers",
    severity: "Medium",
    controls: ["A02", "API8"],
    method: "Inspect response headers (HSTS, CSP, X-Content-Type-Options, CORS) and error verbosity.",
    expected: "Strict headers present, CORS restricted to trusted origins, no stack traces.",
    impact: "Downgrade, MIME-confusion and cross-origin attacks against authenticated sessions.",
  },
  {
    id: "undocumented_endpoint",
    name: "Undocumented endpoint probe",
    severity: "Medium",
    controls: ["API9"],
    method: "Probe common undocumented paths (/v1, /debug, …) that are absent from the OpenAPI spec.",
    expected: "404 for every path that is not in the published inventory.",
    impact: "Forgotten debug or legacy endpoints expose data outside the tested inventory.",
  },
  {
    id: "refund_exceeds_payment",
    name: "Refund exceeds payment",
    severity: "High",
    controls: ["API6", "A06"],
    method: "Request a refund larger than the original payment.",
    expected: "4xx — the refund is rejected server-side.",
    impact: "Direct financial loss through over-refunding.",
    stretch: true,
  },
  {
    id: "skip_confirmation_step",
    name: "Skip confirmation step",
    severity: "High",
    controls: ["API6", "A06"],
    method: "Attempt to complete a two-phase payment without the confirmation step.",
    expected: "409 or 403 — the flow cannot complete unconfirmed.",
    impact: "Payments can be completed without the mandated user confirmation.",
    stretch: true,
  },
  {
    id: "amount_tamper",
    name: "Amount tamper",
    severity: "Critical",
    controls: ["API6", "A06"],
    method: "Replay a payment request with a modified amount.",
    expected: "400 — amounts are recomputed server-side from the order record.",
    impact: "Orders can be settled for an attacker-chosen amount.",
    stretch: true,
  },
];

/** Execution order of the eight core templates (engine v1). */
export const TEST_ORDER: readonly string[] = [
  "bola_swap_id",
  "bfla_role_swap",
  "auth_missing_token",
  "rate_limit_burst",
  "mass_assignment",
  "injection_probe",
  "security_headers",
  "undocumented_endpoint",
];

export const TEST_BY_ID: Record<string, TestTemplateInfo> = Object.fromEntries(
  TEST_CATALOG.map((t) => [t.id, t]),
);

/** Templates executed by the web module rather than the API module. */
export const WEB_TESTS: ReadonlySet<string> = new Set(["security_headers", "injection_probe", "undocumented_endpoint"]);

export interface ModuleInfo {
  id: ScanModule;
  name: string;
  description: string;
  /** False = not implemented by engine v1 → disabled with an explanatory tooltip. */
  available: boolean;
}

export const SCAN_MODULES: ModuleInfo[] = [
  { id: "web", name: "Web", description: "Headers, verbose errors and reflected content.", available: true },
  { id: "api", name: "API", description: "OpenAPI-driven authorization, authentication and rate-limit templates.", available: true },
  { id: "dependency", name: "Dependency", description: "Not in engine v1 — planned (pip-audit / SBOM).", available: false },
  { id: "source", name: "Source", description: "Not in engine v1 — planned (static analysis).", available: false },
  { id: "configuration", name: "Configuration", description: "Not in engine v1 — planned (deploy config review).", available: false },
];

export const PAYMENT_PATHS: readonly string[] = ["/payments", "/refunds", "/transactions"];
