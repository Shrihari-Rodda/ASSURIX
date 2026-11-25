"""Pydantic models and frozen shared constants for Assurix.

The constants in this file (TEMPLATE_CONTROLS, SEVERITY_BY_TEMPLATE,
TITLE_BY_TEMPLATE, REMEDIATION_BY_TEMPLATE, CONTROLS) are the contract
between the backend, the test engine (backend.engine) and the AI layer
(backend.ai). Detection is rule-based and deterministic: severity always
comes from SEVERITY_BY_TEMPLATE, never from AI output.
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field

# ---------------------------------------------------------------- enums ----

Status = Literal["passed", "failed", "error", "not_tested", "not_applicable"]
Severity = Literal["Critical", "High", "Medium", "Low", "Info"]

Template = Literal[
    "bola_swap_id",
    "bfla_role_swap",
    "auth_missing_token",
    "rate_limit_burst",
    "mass_assignment",
    "injection_probe",
    "security_headers",
    "undocumented_endpoint",
]

PlanSource = Literal["ai", "baseline", "rule"]

# ------------------------------------------------------------- pydantic ----


class Finding(BaseModel):
    """One stored test result with masked evidence (frozen shared format)."""

    id: str                       # global human-friendly id, e.g. "F-07"
    run_id: int
    control: str                  # primary OWASP control id, e.g. "API1"
    test_id: str                  # whitelisted template name
    endpoint: str                 # e.g. "GET /transactions/{id}"
    status: Status
    severity: Severity
    title: str
    remediation: str
    request: dict = Field(default_factory=dict)   # masked before storage
    response: dict = Field(default_factory=dict)  # masked before storage
    evidence: dict = Field(default_factory=dict)  # template evidence, masked
    message: str = ""                             # template verdict message
    timestamp: str                # ISO-8601 UTC
    ai_explanation: Optional[str] = None   # labelled "AI-generated" in UI/report
    ai_triage: Optional[str] = None        # labelled "AI-generated" in UI/report


class PlannedTest(BaseModel):
    """One planned test: endpoint -> template -> OWASP control."""

    endpoint: str
    owasp: str                    # primary control id this test maps to
    template: Template
    reason: str = ""
    source: PlanSource = "rule"   # "ai" | "baseline" | "rule"


class TestPlan(BaseModel):
    """A validated, whitelisted test plan."""

    tests: list[PlannedTest] = Field(default_factory=list)


class ProjectIn(BaseModel):
    """Project creation payload. Credentials are stored, never returned."""

    name: str
    base_url: str
    spec: dict | str | None = None  # OpenAPI dict, JSON/YAML text, or None (fetched from target)
    credentials: dict = Field(default_factory=dict)  # e.g. normal_user/admin
    authorized: bool              # must be True; target authorization confirmed


class RunIn(BaseModel):
    """Run creation payload; previous_run_id links a retest to its baseline."""

    project_id: int
    previous_run_id: Optional[int] = None
    credentials: Optional[dict] = None  # optional per-run override; null means use stored


class ChatIn(BaseModel):
    """Question about a run; answers cite stored finding ids only."""

    run_id: int
    question: str
    history: list[dict] = Field(default_factory=list)


# ----------------------------------------------------------- constants ----

# Whitelisted template -> OWASP controls it can produce evidence for.
TEMPLATE_CONTROLS: dict[str, list[str]] = {
    "bola_swap_id": ["API1", "A01"],
    "bfla_role_swap": ["API5", "A01"],
    "auth_missing_token": ["API2", "A07"],
    "rate_limit_burst": ["API4", "A07"],
    "mass_assignment": ["API3"],
    "injection_probe": ["A05"],
    "security_headers": ["A02", "API8"],
    "undocumented_endpoint": ["API9"],
}

# Fixed severity per template. Never derived from AI output.
SEVERITY_BY_TEMPLATE: dict[str, str] = {
    "bola_swap_id": "High",
    "bfla_role_swap": "High",
    "auth_missing_token": "High",
    "rate_limit_burst": "Medium",
    "mass_assignment": "High",
    "injection_probe": "High",
    "security_headers": "Low",
    "undocumented_endpoint": "Medium",
}

# Fixed plain-English vulnerability titles per template (used when a test fails).
TITLE_BY_TEMPLATE: dict[str, str] = {
    "bola_swap_id": "Object belonging to another user is accessible",
    "bfla_role_swap": "Admin function reachable by a normal user",
    "auth_missing_token": "Protected endpoint accessible without authentication",
    "rate_limit_burst": "Authentication endpoint lacks rate limiting",
    "mass_assignment": "Privileged fields accepted in mass assignment",
    "injection_probe": "Injection probe revealed a vulnerability",
    "security_headers": "Security headers or CORS controls are missing or weak",
    "undocumented_endpoint": "Undocumented or debug endpoint is accessible",
    "refund_exceeds_payment": "Refund amount exceeds original payment amount",
    "skip_confirmation_step": "Payment flow confirmation step bypassed",
    "amount_tamper": "Client-side price tampering accepted",
}

# Fixed plain-English titles per template.
# Positive titles used when a security check passes.
PASSED_TITLE_BY_TEMPLATE: dict[str, str] = {
    "bola_swap_id": "Object access correctly restricted to the resource owner",
    "bfla_role_swap": "Admin endpoint correctly blocks normal users",
    "auth_missing_token": "Protected endpoint rejects missing authentication",
    "rate_limit_burst": "Authentication endpoint enforces rate limiting",
    "mass_assignment": "Privileged fields are protected against mass assignment",
    "injection_probe": "Injection probes did not reveal a vulnerability",
    "security_headers": "Required security headers and CORS controls are configured",
    "undocumented_endpoint": "Debug and undocumented endpoints are restricted",
    "refund_exceeds_payment": "Refund amount validated against original transaction",
    "skip_confirmation_step": "Payment flow enforces sequential confirmation steps",
    "amount_tamper": "Payment amount validated against server-side price",
}
# Fixed plain-English remediation (one sentence per template).
REMEDIATION_BY_TEMPLATE: dict[str, str] = {
    "bola_swap_id": "Enforce per-user ownership checks on every object access so a caller can only read resources they own.",
    "bfla_role_swap": "Enforce server-side role checks on admin endpoints and deny non-admin roles by default.",
    "auth_missing_token": "Require and validate a signed token on every protected endpoint and return 401 when it is missing or invalid.",
    "rate_limit_burst": "Add server-side rate limiting and temporary lockout on login and authentication endpoints.",
    "mass_assignment": "Use explicit allow-listed request schemas and ignore or reject unknown privileged fields such as role or is_admin.",
    "injection_probe": "Use parameterized queries and context-aware output encoding, and never return raw errors or stack traces.",
    "security_headers": "Send strict security headers (HSTS, CSP, X-Content-Type-Options) and restrict CORS to trusted origins.",
    "undocumented_endpoint": "Remove or lock down debug and undocumented endpoints and keep the published API inventory in sync.",
    "refund_exceeds_payment": "Validate every refund server-side against the original payment amount.",
    "skip_confirmation_step": "Check server-side that every earlier step in the flow was completed.",
    "amount_tamper": "Never trust the amount from the client; always use the server-side price.",
}

# The 20 controls of the coverage matrix (names per OWASP Top 10:2025 and
# OWASP API Security Top 10:2023 as given in the project brief).
CONTROLS: dict[str, str] = {
    "A01": "Broken Access Control",
    "A02": "Security Misconfiguration",
    "A03": "Software Supply Chain Failures",
    "A04": "Cryptographic Failures",
    "A05": "Injection",
    "A06": "Insecure Design",
    "A07": "Authentication Failures",
    "A08": "Software or Data Integrity Failures",
    "A09": "Security Logging and Alerting Failures",
    "A10": "Mishandling of Exceptional Conditions",
    "API1": "Broken Object Level Authorization",
    "API2": "Broken Authentication",
    "API3": "Broken Object Property Level Authorization",
    "API4": "Unrestricted Resource Consumption",
    "API5": "Broken Function Level Authorization",
    "API6": "Unrestricted Access to Sensitive Business Flows",
    "API7": "Server Side Request Forgery",
    "API8": "Security Misconfiguration",
    "API9": "Improper Inventory Management",
    "API10": "Unsafe Consumption of APIs",
}
