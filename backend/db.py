"""SQLite persistence layer for Assurix.

Standard-library sqlite3 only (no ORM). Every piece of evidence written
through this module is masked first (masking.mask). Credentials are stored
so the engine can log in, but are NEVER returned by any function that
feeds an API response.
"""

import json
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from backend import masking
from backend.models import (
    PASSED_TITLE_BY_TEMPLATE,
    REMEDIATION_BY_TEMPLATE,
    SEVERITY_BY_TEMPLATE,
    TEMPLATE_CONTROLS,
    TITLE_BY_TEMPLATE,
    Finding,
    PlannedTest,
    ProjectIn,
)
from backend.rules import DEFAULT_POLICY, POLICY_FILE, ensure_default_policy

DB_PATH = Path(__file__).resolve().parent.parent / "assurix.db"

EVIDENCE_TRUNCATE = 1500  # max chars per request/response body excerpt

_SCHEMA = """
CREATE TABLE IF NOT EXISTS project (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    base_url TEXT NOT NULL,
    spec TEXT NOT NULL,
    credentials TEXT NOT NULL,
    authorized INTEGER NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS run (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES project(id),
    previous_run_id INTEGER,
    status TEXT NOT NULL DEFAULT 'running',
    message TEXT,
    decision TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS planned_test (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER,
    project_id INTEGER,
    endpoint TEXT NOT NULL,
    owasp TEXT NOT NULL,
    template TEXT NOT NULL,
    reason TEXT,
    source TEXT NOT NULL DEFAULT 'rule'
);
CREATE TABLE IF NOT EXISTS finding (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fid TEXT UNIQUE,
    run_id INTEGER NOT NULL,
    control TEXT NOT NULL,
    test_id TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    status TEXT NOT NULL,
    severity TEXT NOT NULL,
    title TEXT NOT NULL,
    remediation TEXT NOT NULL,
    request TEXT NOT NULL DEFAULT '{}',
    response TEXT NOT NULL DEFAULT '{}',
    evidence TEXT NOT NULL DEFAULT '{}',
    message TEXT NOT NULL DEFAULT '',
    timestamp TEXT NOT NULL,
    ai_explanation TEXT,
    ai_triage TEXT
);
CREATE TABLE IF NOT EXISTS evidence (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fid TEXT NOT NULL,
    run_id INTEGER NOT NULL,
    request TEXT NOT NULL,
    response TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS policy (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    rules TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_cache (
    key TEXT PRIMARY KEY,
    output TEXT
);
CREATE TABLE IF NOT EXISTS attack_path (
    run_id INTEGER PRIMARY KEY,
    payload TEXT NOT NULL,
    generated_at TEXT NOT NULL
);
"""


def _now() -> str:
    """Current UTC time as an ISO-8601 'Z' string."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _dumps(obj: Any) -> str:
    """Compact JSON dump that tolerates non-serializable values."""
    return json.dumps(obj, ensure_ascii=False, default=str)


def _loads(text: Optional[str], default: Any) -> Any:
    """Parse JSON, returning `default` on missing/invalid input."""
    if not text:
        return default
    try:
        return json.loads(text)
    except (ValueError, TypeError):
        return default


def connect() -> sqlite3.Connection:
    """Open a short-lived connection with Row rows and WAL mode."""
    conn = sqlite3.connect(DB_PATH, timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_db() -> None:
    """Create all tables if they do not exist yet."""
    with closing(connect()) as conn, conn:
        conn.executescript(_SCHEMA)
        # Migrate databases created before evidence/message were stored.
        columns = {row[1] for row in conn.execute("PRAGMA table_info(finding)")}
        if "evidence" not in columns:
            conn.execute(
                "ALTER TABLE finding ADD COLUMN evidence TEXT NOT NULL DEFAULT '{}'"
            )
        if "message" not in columns:
            conn.execute(
                "ALTER TABLE finding ADD COLUMN message TEXT NOT NULL DEFAULT ''"
            )


# ------------------------------------------------------------ projects ----


def save_project(p: ProjectIn) -> int:
    """Persist a project (spec + credentials as JSON) and return its id."""
    with closing(connect()) as conn, conn:
        cur = conn.execute(
            "INSERT INTO project (name, base_url, spec, credentials,"
            " authorized, created_at) VALUES (?,?,?,?,?,?)",
            (p.name, p.base_url, _dumps(p.spec), _dumps(p.credentials),
             1 if p.authorized else 0, _now()),
        )
        return int(cur.lastrowid)


def list_projects() -> list[dict]:
    """Public info for every project, newest first. No credentials."""
    with closing(connect()) as conn:
        rows = conn.execute("SELECT id FROM project ORDER BY id DESC").fetchall()
    return [p for p in (get_project(int(r["id"])) for r in rows) if p]


def update_project(pid: int, p: ProjectIn) -> bool:
    """Replace a project's editable fields. Returns False when missing."""
    with closing(connect()) as conn, conn:
        cur = conn.execute(
            "UPDATE project SET name=?, base_url=?, spec=?, credentials=?,"
            " authorized=? WHERE id=?",
            (p.name, p.base_url, _dumps(p.spec), _dumps(p.credentials),
             1 if p.authorized else 0, pid),
        )
        return cur.rowcount > 0


def delete_project(pid: int) -> bool:
    """Delete a project with its runs, findings and plans."""
    with closing(connect()) as conn, conn:
        run_ids = [r[0] for r in conn.execute(
            "SELECT id FROM run WHERE project_id=?", (pid,))]
        for rid in run_ids:
            conn.execute("DELETE FROM evidence WHERE run_id=?", (rid,))
            conn.execute("DELETE FROM finding WHERE run_id=?", (rid,))
            conn.execute("DELETE FROM planned_test WHERE run_id=?", (rid,))
        conn.execute("DELETE FROM run WHERE project_id=?", (pid,))
        conn.execute("DELETE FROM planned_test WHERE project_id=?", (pid,))
        cur = conn.execute("DELETE FROM project WHERE id=?", (pid,))
        return cur.rowcount > 0


def list_runs(limit: int = 50) -> list[dict]:
    """Recent runs with decision and finding counts, newest first."""
    with closing(connect()) as conn:
        rows = conn.execute(
            "SELECT r.id, r.project_id, r.previous_run_id, r.status,"
            " r.created_at, p.name AS project_name FROM run r"
            " JOIN project p ON p.id = r.project_id ORDER BY r.id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    out = []
    for row in rows:
        findings = get_findings(int(row["id"]))
        out.append({
            "run_id": int(row["id"]),
            "project_id": int(row["project_id"]),
            "project_name": row["project_name"],
            "previous_run_id": row["previous_run_id"],
            "status": row["status"],
            "created_at": row["created_at"],
            "decision": (get_decision(int(row["id"])) or {}).get("decision"),
            "failed": sum(1 for f in findings if f.status == "failed"),
            "passed": sum(1 for f in findings if f.status == "passed"),
            "errors": sum(1 for f in findings if f.status == "error"),
            "high_critical": sum(
                1 for f in findings
                if f.status == "failed" and f.severity in ("High", "Critical")
            ),
        })
    return out


def get_project(pid: int) -> Optional[dict]:
    """Return public project info. Never includes credentials or raw spec."""
    with closing(connect()) as conn:
        row = conn.execute("SELECT * FROM project WHERE id=?", (pid,)).fetchone()
    if row is None:
        return None
    n_paths = len((_loads(row["spec"], {}) or {}).get("paths") or {})
    return {
        "id": row["id"],
        "name": row["name"],
        "base_url": row["base_url"],
        "authorized": bool(row["authorized"]),
        "created_at": row["created_at"],
        "documented_endpoints": n_paths,
    }


def load_spec(pid: int) -> dict:
    """Return the stored OpenAPI spec for a project (empty dict if missing)."""
    with closing(connect()) as conn:
        row = conn.execute("SELECT spec FROM project WHERE id=?", (pid,)).fetchone()
    return _loads(row["spec"] if row else None, {}) or {}


def credentials(pid: int) -> dict:
    """Return stored test credentials for a project. API responses must
    never expose this; it is only for the test engine."""
    with closing(connect()) as conn:
        row = conn.execute(
            "SELECT credentials FROM project WHERE id=?", (pid,)
        ).fetchone()
    return _loads(row["credentials"] if row else None, {}) or {}


def project_base(pid: int) -> Optional[str]:
    """Return the target base URL for a project."""
    with closing(connect()) as conn:
        row = conn.execute("SELECT base_url FROM project WHERE id=?", (pid,)).fetchone()
    return row["base_url"] if row else None


# ---------------------------------------------------------------- runs ----


def create_run(project_id: int, previous_run_id: Optional[int] = None) -> int:
    """Create a run in 'running' status and return its id."""
    with closing(connect()) as conn, conn:
        cur = conn.execute(
            "INSERT INTO run (project_id, previous_run_id, status, created_at)"
            " VALUES (?,?, 'running', ?)",
            (project_id, previous_run_id, _now()),
        )
        return int(cur.lastrowid)


def get_run(rid: int) -> Optional[dict]:
    """Return run metadata (no decision payload; see get_decision)."""
    with closing(connect()) as conn:
        row = conn.execute("SELECT * FROM run WHERE id=?", (rid,)).fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "project_id": row["project_id"],
        "previous_run_id": row["previous_run_id"],
        "status": row["status"],
        "message": row["message"],
        "created_at": row["created_at"],
    }


def previous_run_id(rid: int) -> Optional[int]:
    """Return the run this run is a retest of, if any."""
    with closing(connect()) as conn:
        row = conn.execute(
            "SELECT previous_run_id FROM run WHERE id=?", (rid,)
        ).fetchone()
    return row["previous_run_id"] if row else None


def set_run_status(rid: int, status: str, message: Optional[str] = None) -> None:
    """Update a run's status (and message when provided)."""
    with closing(connect()) as conn, conn:
        conn.execute(
            "UPDATE run SET status=?, message=COALESCE(?, message) WHERE id=?",
            (status, message, rid),
        )


def save_decision(rid: int, result: dict) -> None:
    """Store the rules.decide() output for a run."""
    with closing(connect()) as conn, conn:
        conn.execute("UPDATE run SET decision=? WHERE id=?", (_dumps(result), rid))


def get_decision(rid: int) -> Optional[dict]:
    """Return the stored decision for a run, or None if not decided yet."""
    with closing(connect()) as conn:
        row = conn.execute("SELECT decision FROM run WHERE id=?", (rid,)).fetchone()
    return _loads(row["decision"] if row else None, None)


# --------------------------------------------------------- attack paths ----


def save_attack_paths(rid: int, payload: dict) -> None:
    """Persist the generated attack-path payload for a run."""
    with closing(connect()) as conn, conn:
        conn.execute(
            "INSERT INTO attack_path (run_id, payload, generated_at) VALUES (?,?,?)"
            " ON CONFLICT(run_id) DO UPDATE SET payload=excluded.payload,"
            " generated_at=excluded.generated_at",
            (rid, _dumps(payload), payload.get("generated_at") or _now()),
        )


def get_attack_paths(rid: int) -> Optional[dict]:
    """Return the persisted attack-path payload for a run, if generated."""
    with closing(connect()) as conn:
        row = conn.execute(
            "SELECT payload FROM attack_path WHERE run_id=?", (rid,)).fetchone()
    return _loads(row["payload"] if row else None, None)


# -------------------------------------------------------- planned tests ----


def save_planned_tests(run_id_or_project: int, tests: Any,
                       is_run: Optional[bool] = None) -> int:
    """Save a plan for a run or a project; return the number of tests.

    The context is auto-detected (run id wins) unless `is_run` is given
    explicitly, because run and project ids can numerically overlap.
    """
    rows = []
    for t in tests or []:
        item = t if isinstance(t, PlannedTest) else PlannedTest(**t)
        rows.append((item.endpoint, item.owasp, item.template,
                     item.reason, item.source))
    with closing(connect()) as conn, conn:
        if is_run is None:
            is_run = conn.execute(
                "SELECT 1 FROM run WHERE id=?", (run_id_or_project,)
            ).fetchone() is not None
        if is_run:
            prow = conn.execute(
                "SELECT project_id FROM run WHERE id=?", (run_id_or_project,)
            ).fetchone()
            project_id = prow["project_id"] if prow else None
            conn.execute("DELETE FROM planned_test WHERE run_id=?",
                         (run_id_or_project,))
            conn.executemany(
                "INSERT INTO planned_test (run_id, project_id, endpoint,"
                " owasp, template, reason, source) VALUES (?,?,?,?,?,?,?)",
                [(run_id_or_project, project_id) + r for r in rows],
            )
        else:
            conn.execute(
                "DELETE FROM planned_test WHERE project_id=? AND run_id IS NULL",
                (run_id_or_project,),
            )
            conn.executemany(
                "INSERT INTO planned_test (run_id, project_id, endpoint,"
                " owasp, template, reason, source) VALUES (NULL,?,?,?,?,?,?)",
                [(run_id_or_project,) + r for r in rows],
            )
    return len(rows)


def load_planned_tests(run_id_or_project: int,
                       is_run: Optional[bool] = None) -> list[PlannedTest]:
    """Load the plan saved for a run, or the project-level plan."""
    with closing(connect()) as conn:
        if is_run is None:
            is_run = conn.execute(
                "SELECT 1 FROM run WHERE id=?", (run_id_or_project,)
            ).fetchone() is not None
        if is_run:
            rows = conn.execute(
                "SELECT * FROM planned_test WHERE run_id=? ORDER BY id",
                (run_id_or_project,),
            ).fetchall()
            if not rows:  # fall back to the project-level plan
                prow = conn.execute(
                    "SELECT project_id FROM run WHERE id=?", (run_id_or_project,)
                ).fetchone()
                if prow:
                    rows = conn.execute(
                        "SELECT * FROM planned_test WHERE project_id=?"
                        " AND run_id IS NULL ORDER BY id",
                        (prow["project_id"],),
                    ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM planned_test WHERE project_id=? AND run_id"
                " IS NULL ORDER BY id", (run_id_or_project,),
            ).fetchall()
    tests = []
    for r in rows:
        try:
            tests.append(PlannedTest(
                endpoint=r["endpoint"], owasp=r["owasp"],
                template=r["template"], reason=r["reason"] or "",
                source=r["source"] or "rule",
            ))
        except Exception:
            continue  # skip rows that no longer match the whitelist
    return tests


# ------------------------------------------------------------- findings ----


def save_finding(run_id: int, result: dict) -> str:
    """Store one engine result as a finding with masked evidence.

    `result` carries test_id, endpoint, status, severity, request, response.
    control/title/remediation are filled from models.py when absent;
    evidence is masked via masking.mask. Returns the global id "F-xx".
    """
    result = result or {}
    test_id = str(result.get("test_id") or "unknown")

    test_id_to_template = {
        "BOLA-001": "bola_swap_id",
        "BFLA-001": "bfla_role_swap",
        "AUTH-001": "auth_missing_token",
        "RATE-001": "rate_limit_burst",
        "MASS-001": "mass_assignment",
        "INJ-001": "injection_probe",
        "HEADERS-001": "security_headers",
        "INV-001": "undocumented_endpoint",
    }

    template_name = test_id_to_template.get(test_id, test_id)
    controls = TEMPLATE_CONTROLS.get(template_name, [])
    control = result.get("control") or (controls[0] if controls else "A01")

    # Normalize status first before choosing title, severity, or remediation
    raw_status = str(result.get("status") or "error").lower()
    status = {
        "vulnerable": "failed",
        "passed": "passed",
        "failed": "failed",
        "error": "error",
        "not_tested": "not_tested",
        "not_applicable": "not_applicable",
    }.get(raw_status, "error")

    severity = result.get("severity") or (
        SEVERITY_BY_TEMPLATE.get(template_name, "Info") if status == "failed" else "Info"
    )

    # Title selection: preserve custom engine titles, else choose based on normalized status
    if result.get("title"):
        title = str(result["title"])
    elif status == "passed":
        title = PASSED_TITLE_BY_TEMPLATE.get(
            template_name, f"{test_id} security check passed"
        )
    elif status == "failed":
        title = TITLE_BY_TEMPLATE.get(
            template_name, f"{test_id} vulnerability detected"
        )
    elif status == "error":
        title = f"{test_id} check encountered an execution error"
    elif status == "not_tested":
        title = f"{test_id} control not tested"
    elif status == "not_applicable":
        title = f"{test_id} control not applicable"
    else:
        title = f"{test_id} result"

    # Remediation selection: passed findings must NOT display vulnerability remediation instructions
    if status == "passed":
        remediation = "No action required. The automated check passed for the tested scenario."
    elif status == "failed":
        remediation = result.get("remediation") or REMEDIATION_BY_TEMPLATE.get(
            template_name, "Review this endpoint and apply secure defaults."
        )
    elif status == "error":
        remediation = "Investigate test execution failure or endpoint connectivity."
    elif status == "not_tested":
        remediation = "Perform manual or automated testing to evaluate this control."
    elif status == "not_applicable":
        remediation = "Control is outside automated testing scope."
    else:
        remediation = result.get("remediation") or ""
    request = masking.mask(result.get("request") or {})
    response = masking.mask(result.get("response") or {})
    evidence = masking.mask(result.get("evidence") or {})
    message = str(result.get("message") or "")
    request_s, response_s = _dumps(request), _dumps(response)
    evidence_s = _dumps(evidence)
    timestamp = result.get("timestamp") or _now()
    with closing(connect()) as conn, conn:
        cur = conn.execute(
            "INSERT INTO finding (run_id, control, test_id, endpoint, status,"
            " severity, title, remediation, request, response, evidence,"
            " message, timestamp)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (run_id, control, test_id, str(result.get("endpoint") or ""),
             status, severity, title, remediation, request_s, response_s,
             evidence_s, message, timestamp),
        )
        rowid = int(cur.lastrowid)
        fid = f"F-{rowid:02d}"
        conn.execute("UPDATE finding SET fid=? WHERE id=?", (fid, rowid))
        conn.execute(
            "INSERT INTO evidence (fid, run_id, request, response, created_at)"
            " VALUES (?,?,?,?,?)", (fid, run_id, request_s, response_s, _now()),
        )
    return fid


def get_findings(run_id: int) -> list[Finding]:
    """Return all findings of a run (evidence already masked at storage)."""
    with closing(connect()) as conn:
        rows = conn.execute(
            "SELECT * FROM finding WHERE run_id=? ORDER BY id", (run_id,)
        ).fetchall()
        out = []
    for r in rows:
        out.append(Finding(
            id=r["fid"], run_id=r["run_id"], control=r["control"],
            test_id=r["test_id"], endpoint=r["endpoint"],
            status="failed" if r["status"] == "vulnerable" else r["status"],
            severity=r["severity"], title=r["title"], remediation=r["remediation"],
            request=_loads(r["request"], {}), response=_loads(r["response"], {}),
            evidence=_loads(r["evidence"], {}) if "evidence" in r.keys() else {},
            message=r["message"] if "message" in r.keys() else "",
            timestamp=r["timestamp"], ai_explanation=r["ai_explanation"],
            ai_triage=r["ai_triage"],
        ))
    return out


def get_finding_masked(fid: str, run_id: Optional[int] = None) -> Optional[dict]:
    """Return one finding with masked evidence bodies truncated to ~1500 chars."""
    query = "SELECT * FROM finding WHERE fid=?"
    params: list = [fid]
    if run_id is not None:
        query += " AND run_id=?"
        params.append(run_id)
    with closing(connect()) as conn:
        row = conn.execute(query, params).fetchone()
        if row is None:
            return None
        ev = conn.execute(
            "SELECT request, response FROM evidence WHERE fid=?", (fid,)
        ).fetchone()
    request_raw = ev["request"] if ev is not None else row["request"]
    response_raw = ev["response"] if ev is not None else row["response"]
    return {
        "id": row["fid"],
        "run_id": row["run_id"],
        "control": row["control"],
        "test_id": row["test_id"],
        "endpoint": row["endpoint"],
        "status": row["status"],
        "severity": row["severity"],
        "title": row["title"],
        "remediation": row["remediation"],
        "timestamp": row["timestamp"],
        "ai_explanation": row["ai_explanation"],
        "ai_triage": row["ai_triage"],
        "request": _truncate(request_raw),
        "response": _truncate(response_raw),
        "evidence": _truncate(row["evidence"] if "evidence" in row.keys() else "{}"),
        "message": row["message"] if "message" in row.keys() else "",
    }


def _truncate(raw: Optional[str], limit: int = EVIDENCE_TRUNCATE) -> str:
    """Serialize to text and truncate to `limit` characters."""
    text = raw if isinstance(raw, str) else _dumps(raw if raw is not None else {})
    if len(text) > limit:
        return text[:limit] + " [truncated]"
    return text


# --------------------------------------------------------------- policy ----


def load_policy() -> dict:
    """Return the active policy, seeding the file/table from defaults."""
    ensure_default_policy()
    policy = _loads(POLICY_FILE.read_text(encoding="utf-8"), None)
    if not isinstance(policy, dict) or not policy:
        policy = dict(DEFAULT_POLICY)
    with closing(connect()) as conn, conn:
        conn.execute("INSERT OR REPLACE INTO policy (id, rules) VALUES (1, ?)",
                     (_dumps(policy),))
    return policy


def save_policy(rules: dict) -> dict:
    """Persist a validated policy to policy.json and the policy table."""
    with closing(POLICY_FILE.open("w", encoding="utf-8")) as fh:
        json.dump(rules, fh, indent=2)
    with closing(connect()) as conn, conn:
        conn.execute("INSERT OR REPLACE INTO policy (id, rules) VALUES (1, ?)",
                     (_dumps(rules),))
    return rules


# ----------------------------------------------------------- ai context ----


def build_context(run_id: int, prev_run_id: Optional[int] = None) -> dict:
    """Compact snapshot of a run for the AI chat / report layers.

    Returns {"decision", "coverage", "findings" (compact), "diff"|None}.
    rules/coverage/diff are imported lazily here to avoid import cycles.
    """
    from backend import coverage as _coverage
    from backend import diff as _diff
    from backend import rules as _rules

    findings = get_findings(run_id)
    if prev_run_id is None:
        prev_run_id = previous_run_id(run_id)
    cov = _coverage.compute_coverage(findings,
                                     load_planned_tests(run_id, is_run=True))
    decision = get_decision(run_id)
    if decision is None:
        decision = _rules.decide(findings, cov, load_policy())
    return {
        "run_id": run_id,
        "decision": decision,
        "coverage": cov,
        "findings": [
            {"id": f.id, "control": f.control, "test_id": f.test_id,
             "endpoint": f.endpoint, "status": f.status,
             "severity": f.severity, "title": f.title}
            for f in findings
        ],
        "diff": (_diff.diff(get_findings(prev_run_id), findings)
                 if prev_run_id else None),
    }
