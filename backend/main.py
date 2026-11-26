"""Assurix FastAPI application.

Projects, test plans, runs (background execution), findings, evidence,
coverage, diffs, reports, chat and policy. The engine (backend.engine)
and AI layer (backend.ai) are optional and loaded through guarded
imports; the backend starts and serves even when they are missing and
returns HTTP 501 where a missing module is truly required (run execution).
"""

import json
import os
from collections import Counter
from contextlib import asynccontextmanager
from html import escape
from typing import Any, Callable, Optional
from urllib.parse import urlparse

from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, Response

from backend import attack_paths as attack_paths_mod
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
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ],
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


def _ai_status() -> dict:
    """Last observed AI availability from ai.llm (no live call)."""
    try:
        from backend.ai import llm
        status = llm.last_status()
        return {
            "ai_available": status.get("available"),
            "ai_model": status.get("model_used") or getattr(llm, "MODEL", ""),
            "ai_last_error": status.get("error"),
            "ai_checked_at": status.get("checked_at"),
        }
    except (ImportError, AttributeError):
        return {"ai_available": None, "ai_model": "", "ai_last_error": None,
                "ai_checked_at": None}


def _ai_config_error() -> Optional[str]:
    """Clear AI configuration problem (missing key etc.), or None."""
    try:
        from backend.ai import llm
        fn = getattr(llm, "config_error", None)
        return fn() if callable(fn) else None
    except (ImportError, AttributeError):
        return None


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


def _normalize_spec(p: ProjectIn) -> None:
    """Resolve p.spec to a dict: parse text, or fetch the target's /openapi.json."""
    spec = p.spec
    if isinstance(spec, str) and spec.strip():
        try:
            spec = json.loads(spec)
        except json.JSONDecodeError:
            try:
                import yaml
                spec = yaml.safe_load(spec)
            except Exception as exc:
                raise HTTPException(422, f"spec is not valid JSON or YAML: {exc}")
    if not isinstance(spec, dict) or not spec.get("paths"):
        # No usable spec supplied: fetch the target's own OpenAPI document.
        try:
            import requests
            resp = requests.get(p.base_url.rstrip("/") + "/openapi.json", timeout=5)
            resp.raise_for_status()
            spec = resp.json()
        except Exception as exc:
            raise HTTPException(
                422, "No OpenAPI spec supplied and the target's /openapi.json "
                     f"could not be fetched ({type(exc).__name__}). "
                     "Upload a spec file or start the target first.")
    p.spec = spec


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

            if _needs_auth(spec, path_item) and "{" not in path:
                add(
                    "auth_missing_token", f"GET {path}", "API2",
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

    for path in sorted(paths):
        path_item = paths[path]
        if not isinstance(path_item, dict):
            continue
        get_op = path_item.get("get")
        if isinstance(get_op, dict) and get_op.get("parameters"):
            add(
                "injection_probe", f"GET {path}", "A05",
                "Endpoint takes a query input", "rule"
            )

    add(
        "undocumented_endpoint", "GET /debug/config", "API9",
        "Probe for undocumented or debug endpoints", "baseline"
    )

    return tests


def _coerce_tests(raw: Any) -> list[PlannedTest]:
    """Validate planner output against the whitelist; drop invalid entries."""
    method_by_template = {
        "bola_swap_id": {"GET"},
        "bfla_role_swap": {"GET"},
        "auth_missing_token": {"GET"},
        "rate_limit_burst": {"POST"},
        "mass_assignment": {"PUT", "PATCH"},
        "injection_probe": {"GET"},
        "security_headers": {"GET", "POST", "PUT", "PATCH"},
        "undocumented_endpoint": {"GET"},
    }
    out: list[PlannedTest] = []
    for item in raw or []:
        try:
            if isinstance(item, PlannedTest):
                test = item
            elif isinstance(item, dict):
                test = PlannedTest(**item)
            elif hasattr(item, "model_dump"):
                # P3's ai.planner.PlannedTest: same fields, different class.
                test = PlannedTest(**item.model_dump())
            else:
                continue
        except Exception:
            continue  # hallucinated template/endpoint -> dropped
        method = test.endpoint.split(" ", 1)[0].upper()
        allowed = method_by_template.get(test.template)
        if allowed and method not in allowed:
            continue  # template cannot execute against this method
        out.append(test)
    return out


# -------------------------------------------------------- background -----


def _execute_run(rid: int, plan: list[dict], base_url: str, creds: dict,
                 run_plan_fn: Callable) -> None:
    """Background worker: run the plan, store findings, decide, complete."""
    saved = {"count": 0}

    def _on_result(done: int, total: int, res: dict) -> None:
        db.save_finding(rid, res)
        saved["count"] += 1
        db.set_run_status(
            rid, "running",
            message=f"Completed {done}/{total}: {res.get('test_id', 'test')}",
        )

    try:
        try:
            results = run_plan_fn(plan, base_url, creds, on_result=_on_result) or []
        except TypeError:
            results = run_plan_fn(plan, base_url, creds) or []
        if saved["count"] == 0:
            for res in results:
                db.save_finding(rid, res)
        findings = db.get_findings(rid)
        cov = coverage_mod.compute_coverage(
            findings, db.load_planned_tests(rid, is_run=True))
        decision = rules.decide(findings, cov, db.load_policy())
        if (db.get_run(rid) or {}).get("status") == "cancelled":
            return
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
        "ai_config_error": _ai_config_error(),
        **_ai_status(),
    }


@app.post("/ai/test")
def ai_test() -> dict:
    """Explicit minimal provider connectivity check (real request)."""
    try:
        from backend.ai import llm
        return llm.test_connection()
    except (ImportError, AttributeError):
        return {"ok": False, "error": "AI module is not available"}


@app.post("/projects")
def create_project(p: ProjectIn) -> dict:
    """Create a project. Credentials are stored, never echoed back."""
    _normalize_spec(p)
    _validate_target(p)
    return {"id": db.save_project(p)}


@app.get("/projects")
def list_projects() -> dict:
    """All projects (public info only, no credentials)."""
    return {"projects": db.list_projects()}


@app.get("/projects/{pid}")
def get_project(pid: int) -> dict:
    """Public project info (no credentials, no raw spec)."""
    project = db.get_project(pid)
    if project is None:
        raise HTTPException(404, f"Project {pid} not found")
    return project


@app.put("/projects/{pid}")
def update_project(pid: int, p: ProjectIn) -> dict:
    """Update a project's target, spec and credentials."""
    _normalize_spec(p)
    _validate_target(p)
    if not db.update_project(pid, p):
        raise HTTPException(404, f"Project {pid} not found")
    return {"id": pid, "updated": True}


@app.delete("/projects/{pid}")
def delete_project(pid: int) -> dict:
    """Delete a project and all of its runs and findings."""
    if not db.delete_project(pid):
        raise HTTPException(404, f"Project {pid} not found")
    return {"id": pid, "deleted": True}


@app.get("/runs")
def list_runs() -> dict:
    """Recent runs across projects for the dashboard."""
    return {"runs": db.list_runs()}


@app.get("/dashboard")
def dashboard() -> dict:
    """Real aggregate counts from stored projects, runs and findings."""
    projects = db.list_projects()
    runs = db.list_runs(limit=200)
    return {
        "total_projects": len(projects),
        "total_runs": len(runs),
        "failed_checks": sum(r["failed"] for r in runs),
        "passed_checks": sum(r["passed"] for r in runs),
        "error_checks": sum(r["errors"] for r in runs),
        "high_critical_findings": sum(r["high_critical"] for r in runs),
        "recent_runs": runs[:10],
    }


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
                # The planner itself falls back to rules when AI is off;
                # label the source by who actually proposed the tests.
                source = "ai" if any(t.source == "ai" for t in tests) else "fallback"
        except Exception as exc:
            note = f"AI planner failed ({type(exc).__name__}); used rule-based fallback."
    if not tests:
        tests = _fallback_plan(spec)
        source = "fallback"
    if note is None and source == "fallback":
        cfg_error = _ai_config_error()
        if cfg_error:
            note = f"AI unavailable ({cfg_error}); used rule-based fallback."
        elif _ai_status().get("ai_last_error"):
            note = (
                f"AI planning failed ({_ai_status()['ai_last_error']}); "
                "used rule-based fallback."
            )
        elif not _ai_flags()[0]:
            note = "AI is disabled; used rule-based fallback."
        else:
            note = "AI planner returned no usable tests; used rule-based fallback."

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
    creds = r.credentials or db.credentials(r.project_id)
    background.add_task(
        _execute_run, rid, [t.model_dump() for t in plan],
        db.project_base(r.project_id) or "", creds,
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
    planned = len(db.load_planned_tests(rid, is_run=True))
    done = sum(severity_counts.values())
    percent = 100 if run["status"] == "complete" else (
        round(100 * done / planned) if planned else 0)
    return {
        "run_id": rid,
        "project_id": run["project_id"],
        "previous_run_id": run["previous_run_id"],
        "status": run["status"],
        "message": run["message"],
        "created_at": run["created_at"],
        "base_url": db.project_base(run["project_id"]),
        "progress": {"percent": percent, "tests_done": done,
                     "tests_total": planned},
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


@app.get("/runs/{rid}/attack-paths")
def get_attack_paths(rid: int) -> dict:
    """Deterministic attack-path graph generated from stored findings."""
    run = db.get_run(rid)
    if run is None:
        raise HTTPException(404, f"Run {rid} not found")
    findings = db.get_findings(rid)
    planned = db.load_planned_tests(rid, is_run=True)
    project = db.get_project(run["project_id"]) or {}
    payload = attack_paths_mod.build_attack_paths(rid, findings, planned, project)
    db.save_attack_paths(rid, payload)
    return payload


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
                             f'attachment; filename="assurix-run-{rid}.pdf"'})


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
    ai_note: Optional[str] = None
    if enabled:
        cfg_error = _ai_config_error()
        if cfg_error:
            ai_note = f"AI unavailable ({cfg_error}); deterministic answer shown."
        else:
            chat_fn = _ai_chat_fn(provider)
            if chat_fn is not None:
                try:
                    answer = chat_fn(c.question, c.run_id, c.history)
                    if isinstance(answer, str) and answer.strip():
                        return {"answer": answer.strip(), "ai_generated": True}
                    ai_note = "AI returned no answer; deterministic answer shown."
                except Exception as exc:
                    ai_note = (
                        f"AI provider failed ({type(exc).__name__}); "
                        "deterministic answer shown."
                    )
    ctx = db.build_context(c.run_id)
    answer = _deterministic_answer(c.run_id, ctx)
    try:
        from backend.ai.chat import answer_from_findings
        findings = [f.model_dump() for f in db.get_findings(c.run_id)]
        answer = answer_from_findings(c.question, findings, ctx.get("decision"))
    except Exception:
        pass  # keep the run-level deterministic answer
    if ai_note:
        answer = ai_note + "\n" + answer
    return {"answer": answer, "ai_generated": False}


@app.get("/projects/{pid}/spec")
def get_project_spec(pid: int) -> dict:
    """The stored OpenAPI spec for a project (for inventory views)."""
    if db.get_project(pid) is None:
        raise HTTPException(404, f"Project {pid} not found")
    return db.load_spec(pid)


@app.get("/runs/{rid}/summary")
def get_run_summary(rid: int) -> dict:
    """Deterministic run summary built only from stored findings."""
    run = db.get_run(rid)
    if run is None:
        raise HTTPException(404, f"Run {rid} not found")
    findings = db.get_findings(rid)
    decision = db.get_decision(rid) or {}
    failed = [f for f in findings if f.status == "failed"]
    passed = [f for f in findings if f.status == "passed"]
    errored = [f for f in findings if f.status == "error"]
    lines = [
        f"Run {rid} executed {len(findings)} checks: "
        f"{len(passed)} passed, {len(failed)} failed, {len(errored)} errored.",
        f"Release decision: {decision.get('decision', 'pending')}.",
    ]
    lines.extend(decision.get("reasons") or [])
    if failed:
        lines.append("Failed: " + ", ".join(
            f"{f.id} ({f.severity}, {f.endpoint})" for f in failed))
    return {"summary": "\n".join(lines), "ai_generated": False}


@app.get("/runs/{rid}/logs")
def get_run_logs(rid: int) -> dict:
    """Real stored run progress lines (status message + finding verdicts)."""
    run = db.get_run(rid)
    if run is None:
        raise HTTPException(404, f"Run {rid} not found")
    logs = [f"Run {rid} status: {run['status']}"]
    if run.get("message"):
        logs.append(str(run["message"]))
    for f in db.get_findings(rid):
        logs.append(f"{f.test_id} {f.endpoint} -> {f.status} ({f.severity})")
    return {"run_id": rid, "logs": logs}


@app.post("/runs/{rid}/cancel")
def cancel_run(rid: int) -> dict:
    """Mark a running run cancelled; execution stops before any decision."""
    run = db.get_run(rid)
    if run is None:
        raise HTTPException(404, f"Run {rid} not found")
    if run["status"] in ("complete", "failed", "cancelled"):
        return {"run_id": rid, "status": run["status"]}
    db.set_run_status(rid, "cancelled", message="Cancelled by operator.")
    return {"run_id": rid, "status": "cancelled"}


@app.get("/notifications")
def list_notifications() -> dict:
    """Notifications derived from real run outcomes (no stored inbox)."""
    items = []
    for r in db.list_runs(limit=20):
        if r["status"] == "complete":
            items.append({
                "id": f"run-{r['run_id']}-complete",
                "kind": "scan_completed",
                "title": f"Scan {r['run_id']} completed",
                "body": f"{r['project_name']}: decision {r['decision'] or 'pending'}, "
                        f"{r['failed']} failed, {r['passed']} passed.",
                "scan_id": str(r["run_id"]),
                "created_at": r["created_at"],
                "read": False,
            })
        elif r["status"] == "failed":
            items.append({
                "id": f"run-{r['run_id']}-failed",
                "kind": "scan_failed",
                "title": f"Scan {r['run_id']} failed",
                "body": f"{r['project_name']}: scan execution failed.",
                "scan_id": str(r["run_id"]),
                "created_at": r["created_at"],
                "read": False,
            })
    return {"notifications": items}


@app.post("/notifications/{nid}/read")
def mark_notification_read(nid: str) -> dict:
    """Acknowledge a derived notification (read state is client-side)."""
    return {"id": nid, "read": True}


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
