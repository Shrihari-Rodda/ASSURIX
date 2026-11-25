"""Assurix FastAPI application.

Projects, test plans, runs (background execution), findings, evidence,
coverage, diffs, reports, chat and policy. The engine (backend.engine)
and AI layer (backend.ai) are optional and loaded through guarded
imports; the backend starts and serves even when they are missing and
returns HTTP 501 where a missing module is truly required (run execution).
"""

import os
from collections import Counter
from contextlib import asynccontextmanager
from html import escape
from typing import Any, Callable, Optional
from urllib.parse import urlparse

from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, Response

from backend import coverage as coverage_mod
from backend import db, diff as diff_mod, report, rules
from backend.models import ChatIn, PlannedTest, ProjectIn, RunIn

_METHOD_ORDER = ("get", "post", "put", "patch", "delete")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Create tables and the default policy.json on startup."""
    db.init_db()
    rules.ensure_default_policy()
    yield


app = FastAPI(title="Assurix", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------- guarded imports ----


def _engine_runner() -> Optional[Callable]:
    """Return engine.runner.run_plan, or None when engine/ is missing."""
    try:
        from backend.engine import runner
        return getattr(runner, "run_plan", None)
    except (ImportError, AttributeError):
        return None


def _ai_planner() -> Optional[Callable]:
    """Return ai.planner.make_plan, or None when ai/ is missing."""
    try:
        from backend.ai import planner
        return getattr(planner, "make_plan", None)
    except (ImportError, AttributeError):
        return None


def _ai_flags() -> tuple[bool, str]:
    """Return (AI_ENABLED, PROVIDER) from ai.llm; (False, '') when absent."""
    try:
        from backend.ai import llm
        return bool(getattr(llm, "AI_ENABLED", False)), \
            str(getattr(llm, "PROVIDER", ""))
    except (ImportError, AttributeError):
        return False, ""


def _ai_chat_fn(provider: str) -> Optional[Callable]:
    """Return ai.chat.chat_tools (anthropic) or chat_retrieval (others)."""
    try:
        from backend.ai.chat import chat_retrieval, chat_tools
        if provider == "anthropic":
            return chat_tools or chat_retrieval
        return chat_retrieval or chat_tools
    except (ImportError, AttributeError):
        return None


# --------------------------------------------------------- validation ----


def _allowed_hosts() -> set[str]:
    """Target host allowlist from ALLOWED_HOSTS (default localhost only)."""
    raw = os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1")
    return {h.strip().lower() for h in raw.split(",") if h.strip()}


def _validate_target(p: ProjectIn) -> None:
    """Raise HTTP 422 unless authorized, spec is OpenAPI and host allowed."""
    if not p.authorized:
        raise HTTPException(
            422, "Target authorization must be confirmed (authorized=true). "
                 "Only systems you own or are permitted to test may be scanned.")
    if not isinstance(p.spec, dict) or not isinstance(p.spec.get("paths"), dict) \
            or not p.spec["paths"]:
        raise HTTPException(
            422, "spec must be an OpenAPI object with a non-empty 'paths' section.")
    parsed = urlparse(p.base_url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(
            422, "base_url must be an absolute http(s) URL, e.g. http://localhost:9000.")
    if parsed.hostname.lower() not in _allowed_hosts():
        raise HTTPException(
            422, f"Target host '{parsed.hostname}' is not in the allowlist "
                 f"({', '.join(sorted(_allowed_hosts()))}). Only authorized, "
                 "allowlisted hosts can be tested.")


# -------------------------------------------------- rule-based plan ------


def _rep_method(methods: dict) -> Optional[str]:
    """Pick a representative HTTP method for a path entry."""
    for m in _METHOD_ORDER:
        if m in methods and isinstance(methods[m], dict):
            return m
    for key in methods:
        if key.lower() in ("head", "options"):
            return key.lower()
    return None


def _needs_auth(spec: dict, path_item: dict) -> bool:
    """True when the spec declares a security requirement (global or op)."""
    if spec.get("security"):
        return True
    return any(isinstance(op, dict) and op.get("security")
               for op in path_item.values())


def _fallback_plan(spec: dict) -> list[PlannedTest]:
    """Build a deterministic security test plan from the OpenAPI spec."""
    spec = spec or {}
    tests: list[PlannedTest] = []
    seen: set[tuple[str, str]] = set()

    def add(template: str, endpoint: str, owasp: str,
            reason: str, source: str) -> None:
        key = (endpoint, template)
        if key in seen:
            return
        seen.add(key)
        try:
            tests.append(PlannedTest(
                endpoint=endpoint,
                owasp=owasp,
                template=template,
                reason=reason,
                source=source,
            ))
        except Exception:
            return

    paths = spec.get("paths") or {}

    for path in sorted(paths):
        path_item = paths[path]
        if not isinstance(path_item, dict):
            continue

        methods = [
            method for method in _METHOD_ORDER
            if method in path_item and isinstance(path_item[method], dict)
        ]

        if not methods:
            continue

        low = path.lower()

        for method in methods:
            endpoint = f"{method.upper()} {path}"

            if method == "get" and not any(
                test.template == "security_headers" for test in tests
            ):
                add(
                    "security_headers", endpoint, "A02",
                    "Baseline security configuration check", "baseline"
                )

            if _needs_auth(spec, path_item):
                add(
                    "auth_missing_token", endpoint, "API2",
                    "Endpoint declares a security requirement", "baseline"
                )

            if "{" in path:
                add(
                    "bola_swap_id", endpoint, "API1",
                    "Path contains an object id parameter", "rule"
                )

            if "admin" in low:
                add(
                    "bfla_role_swap", endpoint, "API5",
                    "Path appears to expose an admin function", "rule"
                )

            if "login" in low or "auth" in low:
                add(
                    "rate_limit_burst", endpoint, "API4",
                    "Authentication path should be rate limited", "rule"
                )

            if path.rstrip("/") == "/profile" and method in ("put", "patch"):
                add(
                    "mass_assignment", endpoint, "API3",
                    "Profile update may accept extra privileged fields", "rule"
                )

    if "/profile" in paths:
        add(
            "auth_missing_token", "GET /profile", "API2",
            "Verify that protected profile data requires authentication",
            "baseline"
        )

    return tests


def _coerce_tests(raw: Any) -> list[PlannedTest]:
    """Validate planner output against the whitelist; drop invalid entries."""
    out: list[PlannedTest] = []
    for item in raw or []:
        try:
            if isinstance(item, PlannedTest):
                out.append(item)
            elif isinstance(item, dict):
                out.append(PlannedTest(**item))
            elif hasattr(item, "model_dump"):
                # P3's ai.planner.PlannedTest: same fields, different class.
                out.append(PlannedTest(**item.model_dump()))
        except Exception:
            continue  # hallucinated template/endpoint -> dropped
    return out


# -------------------------------------------------------- background -----


def _execute_run(rid: int, plan: list[dict], base_url: str, creds: dict,
                 run_plan_fn: Callable) -> None:
    """Background worker: run the plan, store findings, decide, complete."""
    try:
        results = run_plan_fn(plan, base_url, creds) or []
        for res in results:
            db.save_finding(rid, res)
        findings = db.get_findings(rid)
        cov = coverage_mod.compute_coverage(
            findings, db.load_planned_tests(rid, is_run=True))
        decision = rules.decide(findings, cov, db.load_policy())
        db.save_decision(rid, decision)
        db.set_run_status(rid, "complete")
    except Exception as exc:  # keep the failure visible on the run itself
        db.set_run_status(rid, "failed", message=str(exc))


# ------------------------------------------------------------- routes ----


@app.get("/health")
def health() -> dict:
    """Liveness plus which optional modules are available."""
    ai_enabled, provider = _ai_flags()
    return {
        "status": "ok",
        "app": "Assurix",
        "engine_available": _engine_runner() is not None,
        "ai_enabled": ai_enabled,
        "ai_provider": provider,
    }


@app.post("/projects")
def create_project(p: ProjectIn) -> dict:
    """Create a project. Credentials are stored, never echoed back."""
    _validate_target(p)
    return {"id": db.save_project(p)}


@app.get("/projects/{pid}")
def get_project(pid: int) -> dict:
    """Public project info (no credentials, no raw spec)."""
    project = db.get_project(pid)
    if project is None:
        raise HTTPException(404, f"Project {pid} not found")
    return project


@app.post("/projects/{pid}/plan")
def create_plan(pid: int) -> dict:
    """Plan tests for a project via AI planner, with rule-based fallback."""
    if db.get_project(pid) is None:
        raise HTTPException(404, f"Project {pid} not found")
    spec = db.load_spec(pid)
    tests: list[PlannedTest] = []
    source = "fallback"
    note: Optional[str] = None

    planner = _ai_planner()
    if planner is not None:
        try:
            tests = _coerce_tests(planner(spec))
            if tests:
                source = "ai"
        except Exception as exc:
            note = f"AI planner failed ({exc}); used rule-based fallback."
    if not tests:
        tests = _fallback_plan(spec)
        source = "fallback"
    if note is None and source == "fallback":
        note = "AI planner not available; used rule-based fallback."

    db.save_planned_tests(pid, tests, is_run=False)
    return {"project_id": pid, "source": source, "note": note,
            "tests": [t.model_dump() for t in tests]}


@app.post("/runs")
def create_run(r: RunIn, background: BackgroundTasks) -> dict:
    """Create a run and execute the plan in the background."""
    if db.get_project(r.project_id) is None:
        raise HTTPException(404, f"Project {r.project_id} not found")
    if r.previous_run_id is not None and db.get_run(r.previous_run_id) is None:
        raise HTTPException(404, f"Previous run {r.previous_run_id} not found")
    run_plan_fn = _engine_runner()
    if run_plan_fn is None:
        raise HTTPException(
            501, "Test engine backend.engine.runner.run_plan is not available "
                 "yet; runs cannot be executed until the engine module lands.")
    plan = db.load_planned_tests(r.project_id, is_run=False)
    if not plan:
        raise HTTPException(
            422, f"No test plan for project {r.project_id}; "
                 "call POST /projects/{id}/plan first.")
    rid = db.create_run(r.project_id, r.previous_run_id)
    db.save_planned_tests(rid, plan, is_run=True)
    background.add_task(
        _execute_run, rid, [t.model_dump() for t in plan],
        db.project_base(r.project_id) or "", db.credentials(r.project_id),
        run_plan_fn)
    return {"run_id": rid, "status": "running"}


@app.get("/runs/{rid}")
def get_run(rid: int) -> dict:
    """Run status, decision and severity counts."""
    run = db.get_run(rid)
    if run is None:
        raise HTTPException(404, f"Run {rid} not found")
    counts = Counter(f.severity for f in db.get_findings(rid))
    severity_counts = {sev: counts.get(sev, 0)
                       for sev in ("Critical", "High", "Medium", "Low", "Info")}
    return {
        "run_id": rid,
        "project_id": run["project_id"],
        "previous_run_id": run["previous_run_id"],
        "status": run["status"],
        "message": run["message"],
        "created_at": run["created_at"],
        "decision": db.get_decision(rid),
        "severity_counts": severity_counts,
    }


@app.get("/runs/{rid}/planned-tests")
def get_planned_tests(rid: int) -> dict:
    """The plan executed (or to be executed) by a run."""
    if db.get_run(rid) is None:
        raise HTTPException(404, f"Run {rid} not found")
    tests = db.load_planned_tests(rid, is_run=True)
    return {"run_id": rid, "tests": [t.model_dump() for t in tests]}


@app.get("/runs/{rid}/findings")
def get_run_findings(rid: int) -> dict:
    """All findings of a run (evidence masked at storage time)."""
    if db.get_run(rid) is None:
        raise HTTPException(404, f"Run {rid} not found")
    findings = db.get_findings(rid)
    return {"run_id": rid, "count": len(findings),
            "findings": [f.model_dump() for f in findings]}


@app.get("/findings/{fid}/evidence")
def get_evidence(fid: str) -> dict:
    """Masked evidence for one finding (bodies truncated)."""
    evidence = db.get_finding_masked(fid)
    if evidence is None:
        raise HTTPException(404, f"Finding {fid} not found")
    return evidence


@app.get("/runs/{rid}/coverage")
def get_coverage(rid: int) -> dict:
    """The 20-control coverage matrix for a run."""
    if db.get_run(rid) is None:
        raise HTTPException(404, f"Run {rid} not found")
    findings = db.get_findings(rid)
    cov = coverage_mod.compute_coverage(
        findings, db.load_planned_tests(rid, is_run=True))
    return {"run_id": rid, "coverage": cov}


@app.get("/runs/{a}/diff/{b}")
def get_diff(a: int, b: int) -> dict:
    """Retest diff: run a (before) vs run b (after)."""
    if db.get_run(a) is None:
        raise HTTPException(404, f"Run {a} not found")
    if db.get_run(b) is None:
        raise HTTPException(404, f"Run {b} not found")
    result = diff_mod.diff(db.get_findings(a), db.get_findings(b))
    return {"previous_run": a, "current_run": b, **result}


@app.get("/runs/{rid}/report")
def get_report(rid: int, fmt: str = "html"):
    """VAPT report; HTML always works, PDF falls back to HTML with a note."""
    if db.get_run(rid) is None:
        raise HTTPException(404, f"Run {rid} not found")
    if fmt not in ("html", "pdf"):
        raise HTTPException(422, "fmt must be 'html' or 'pdf'")
    if fmt == "html":
        return HTMLResponse(report.render_report(rid, "html"))
    try:
        pdf_bytes = report.render_report(rid, "pdf")
    except Exception as exc:
        note = ('<div style="padding:10px;background:#fef9c3;border:1px solid '
                f'#d97706;margin-bottom:12px">PDF unavailable: '
                f'{escape(str(exc))}. Showing HTML instead.</div>')
        html = report.render_report(rid, "html")
        html = html.replace("<body>", "<body>" + note, 1)
        return HTMLResponse(html)
    return Response(content=pdf_bytes, media_type="application/pdf",
                    headers={"Content-Disposition":
                             f'inline; filename="assurix-run-{rid}.pdf"'})


def _deterministic_answer(run_id: int, ctx: dict) -> str:
    """Rule-based chat answer built only from stored run data."""
    decision = ctx.get("decision") or {}
    lines = [f"Run {run_id}: release decision is "
             f"{decision.get('decision', 'unknown')}."]
    lines.extend(f"- {r}" for r in (decision.get("reasons") or [])[:5])
    if decision.get("warnings"):
        lines.append("Warnings: " + "; ".join(decision["warnings"][:3]))
    failed = [f for f in ctx.get("findings", []) if f["status"] == "failed"]
    if failed:
        lines.append("Failed findings: " + ", ".join(
            f"{f['id']} ({f['severity']}, {f['endpoint']})" for f in failed))
    change = ctx.get("diff")
    if change:
        s = change["summary"]
        lines.append(f"Compared to the previous run: {s['fixed']} fixed, "
                     f"{s['still_open']} still open, {s['new']} new "
                     f"(fixed: {', '.join(change['fixed']) or '-'}; "
                     f"still open: {', '.join(change['still_open']) or '-'}; "
                     f"new: {', '.join(change['new']) or '-'}).")
    lines.append("AI assistance is unavailable; this answer comes only from "
                 "stored run data. Ask about a finding ID (e.g. F-01) for "
                 "its evidence.")
    return "\n".join(lines)


@app.post("/chat")
def chat(c: ChatIn) -> dict:
    """Chat with a run's report; AI when enabled, deterministic otherwise."""
    if db.get_run(c.run_id) is None:
        raise HTTPException(404, f"Run {c.run_id} not found")
    enabled, provider = _ai_flags()
    if enabled:
        chat_fn = _ai_chat_fn(provider)
        if chat_fn is not None:
            try:
                answer = chat_fn(c.question, c.run_id, c.history)
                if isinstance(answer, str) and answer.strip():
                    return {"answer": answer.strip(), "ai_generated": True}
            except Exception:
                pass  # fall through to the deterministic answer
    ctx = db.build_context(c.run_id)
    return {"answer": _deterministic_answer(c.run_id, ctx),
            "ai_generated": False}


@app.get("/policy")
def get_policy() -> dict:
    """The active release policy."""
    return db.load_policy()


@app.put("/policy")
def put_policy(policy: dict) -> dict:
    """Update the release policy (validated, persisted to file + table)."""
    required = {
        "block_on_severity": list,
        "mandatory_controls": list,
        "block_on_medium_for_endpoints_matching": list,
        "warn_on_untested": bool,
    }
    for key, kind in required.items():
        if key not in policy:
            raise HTTPException(422, f"policy is missing required key '{key}'")
        if not isinstance(policy[key], kind):
            raise HTTPException(422, f"policy key '{key}' must be "
                                     f"{kind.__name__}")
    for key in ("block_on_severity", "mandatory_controls",
                "block_on_medium_for_endpoints_matching"):
        if not all(isinstance(x, str) for x in policy[key]):
            raise HTTPException(422, f"policy key '{key}' must be a list "
                                     "of strings")
    return db.save_policy(policy)
