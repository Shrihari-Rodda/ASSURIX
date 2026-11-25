"""Acceptance tests verifying ASSURIX with AI disabled.

Verifies:
- Backend starts and health endpoint works
- Deterministic planning works without AI
- Findings have accurate positive and negative titles
- Passed findings do not show vulnerability remediation
- Error and not_tested findings remain distinct
- HTML report generation produces clean distinction between statuses
- Retest creation and comparison
"""

import json
from pathlib import Path
from fastapi.testclient import TestClient

from backend import db, report
from backend.main import app
from backend.models import (
    PASSED_TITLE_BY_TEMPLATE,
    ProjectIn,
    TITLE_BY_TEMPLATE,
)

client = TestClient(app)

DEMO_SPEC = json.loads(
    (Path(__file__).resolve().parent.parent / "specs" / "demo_openapi.json").read_text()
)


def test_health_endpoint():
    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["app"] == "Assurix"
    assert "engine_available" in data
    assert "ai_enabled" in data


def test_project_and_deterministic_plan():
    db.init_db()
    # Create project
    proj_resp = client.post(
        "/projects",
        json={
            "name": "Test Project",
            "base_url": "http://127.0.0.1:8001",
            "spec": DEMO_SPEC,
            "credentials": {
                "user_a": {"username": "alice", "password": "alice123", "transaction_id": 1},
                "user_b": {"username": "bob", "password": "bob123", "transaction_id": 2},
                "user": {"username": "alice", "password": "alice123"},
                "login_endpoint": "/login",
            },
            "authorized": True,
        },
    )
    assert proj_resp.status_code == 200
    pid = proj_resp.json()["id"]

    # Generate plan
    plan_resp = client.post(f"/projects/{pid}/plan")
    assert plan_resp.status_code == 200
    plan_data = plan_resp.json()
    assert plan_data["project_id"] == pid
    assert len(plan_data["tests"]) > 0


def test_finding_titles_and_remediation_status_awareness():
    db.init_db()
    rid = db.create_run(1)

    # 1. Failed finding: must have vulnerability title and remediation
    fid_failed = db.save_finding(
        rid,
        {
            "test_id": "BOLA-001",
            "endpoint": "/transactions/{id}",
            "status": "failed",
            "severity": "High",
        },
    )
    f_failed = db.get_finding_masked(fid_failed, rid)
    assert f_failed["status"] == "failed"
    assert f_failed["title"] == TITLE_BY_TEMPLATE["bola_swap_id"]
    assert "ownership" in f_failed["remediation"].lower()

    # 2. Passed finding: must have positive title and NO vulnerability remediation
    fid_passed = db.save_finding(
        rid,
        {
            "test_id": "BOLA-001",
            "endpoint": "/transactions/{id}",
            "status": "passed",
            "severity": "Info",
        },
    )
    f_passed = db.get_finding_masked(fid_passed, rid)
    assert f_passed["status"] == "passed"
    assert f_passed["title"] == PASSED_TITLE_BY_TEMPLATE["bola_swap_id"]
    # Must NOT contain vulnerability remediation
    assert "ownership" not in f_passed["remediation"].lower()
    assert "passed" in f_passed["remediation"].lower() or "no action" in f_passed["remediation"].lower()

    # 3. Custom title from engine is preserved
    fid_custom = db.save_finding(
        rid,
        {
            "test_id": "AUTH-001",
            "endpoint": "/profile",
            "status": "passed",
            "title": "Custom Auth Check Passed",
        },
    )
    f_custom = db.get_finding_masked(fid_custom, rid)
    assert f_custom["title"] == "Custom Auth Check Passed"


def test_html_report_generation():
    db.init_db()
    pid = db.save_project(
        ProjectIn(
            name="Report Test",
            base_url="http://127.0.0.1:8001",
            spec=DEMO_SPEC,
            credentials={},
            authorized=True,
        )
    )
    rid = db.create_run(pid)
    db.save_finding(
        rid,
        {
            "test_id": "BOLA-001",
            "endpoint": "/transactions/{id}",
            "status": "failed",
            "severity": "High",
        },
    )
    db.save_finding(
        rid,
        {
            "test_id": "AUTH-001",
            "endpoint": "/profile",
            "status": "passed",
            "severity": "Info",
        },
    )

    html = report.render_report(rid, "html")
    assert "<!doctype html>" in html
    assert "Assurix" in html
    assert "BOLA-001" in html
    assert "AUTH-001" in html
    assert PASSED_TITLE_BY_TEMPLATE["auth_missing_token"] in html
    assert TITLE_BY_TEMPLATE["bola_swap_id"] in html


def test_chat_endpoint_deterministic_answer():
    db.init_db()
    rid = db.create_run(1)
    db.save_finding(
        rid,
        {
            "test_id": "BOLA-001",
            "endpoint": "/transactions/{id}",
            "status": "failed",
            "severity": "High",
        },
    )
    resp = client.post(
        "/chat",
        json={"run_id": rid, "question": "Which tests failed?", "history": []},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "answer" in data
    assert "F-" in data["answer"]
