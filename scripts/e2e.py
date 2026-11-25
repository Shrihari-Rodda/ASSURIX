"""End-to-end integration check for ASSURIX.

Requires the demo target and ASSURIX backend to be running:

    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    uvicorn backend.main:app --host 127.0.0.1 --port 8000
    EXPECT=vulnerable python scripts/e2e.py

Set EXPECT=passed with FIXED=1. The script creates a real project, plan
and run through the API and asserts every core template produced the
expected verdict from executed evidence.
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

import requests

API = os.getenv("ASSURIX_API", "http://127.0.0.1:8000")
DEMO = os.getenv("DEMO_URL", "http://127.0.0.1:8001")
EXPECT = os.getenv("EXPECT", "vulnerable")  # vulnerable | passed
EXPECTED_STATUS = "failed" if EXPECT == "vulnerable" else "passed"
CORE_TESTS = {
    "BOLA-001",
    "BFLA-001",
    "AUTH-001",
    "RATE-001",
    "MASS-001",
    "INJ-001",
    "HEADERS-001",
    "INV-001",
}


def main() -> int:
    spec = json.loads(
        (Path(__file__).resolve().parent.parent / "specs" / "demo_openapi.json").read_text()
    )
    creds = {
        "user_a": {"username": "alice", "password": "alice123", "transaction_id": 1},
        "user_b": {"username": "bob", "password": "bob123", "transaction_id": 2},
        "user": {"username": "alice", "password": "alice123"},
        "login_endpoint": "/login",
    }
    health = requests.get(f"{API}/health", timeout=5).json()
    assert health["engine_available"], health

    project = requests.post(
        f"{API}/projects",
        json={
            "name": "e2e",
            "base_url": DEMO,
            "spec": spec,
            "credentials": creds,
            "authorized": True,
        },
        timeout=5,
    )
    project.raise_for_status()
    pid = project.json()["id"]

    plan = requests.post(f"{API}/projects/{pid}/plan", timeout=10).json()
    assert plan["tests"], plan
    print(f"plan source={plan['source']} tests={len(plan['tests'])}")

    run = requests.post(f"{API}/runs", json={"project_id": pid}, timeout=10).json()
    rid = run["run_id"]
    for _ in range(90):
        state = requests.get(f"{API}/runs/{rid}", timeout=5).json()
        if state["status"] in ("complete", "failed"):
            break
        time.sleep(1)
    assert state["status"] == "complete", state

    findings = requests.get(f"{API}/runs/{rid}/findings", timeout=5).json()["findings"]
    by_test: dict[str, list[str]] = {}
    for finding in findings:
        by_test.setdefault(finding["test_id"], []).append(finding["status"])
        print(
            f"{finding['id']} {finding['test_id']} {finding['endpoint']} "
            f"{finding['status']} {finding['severity']}"
        )
    missing = CORE_TESTS - set(by_test)
    assert not missing, f"core tests missing from run: {missing}"
    wrong = {
        test: statuses
        for test, statuses in by_test.items()
        if test in CORE_TESTS and EXPECTED_STATUS not in statuses
    }
    assert not wrong, f"expected {EXPECTED_STATUS}: {wrong}"
    errors = [f for f in findings if f["status"] == "error"]
    assert not errors, f"errored findings: {errors}"

    decision = state["decision"]["decision"]
    expected_decision = "NO-GO" if EXPECT == "vulnerable" else "GO"
    assert decision == expected_decision, state["decision"]

    chat = requests.post(
        f"{API}/chat",
        json={"run_id": rid, "question": "Which tests failed?", "history": []},
        timeout=10,
    ).json()
    assert chat["answer"], chat
    print(f"E2E PASSED expect={EXPECT} decision={decision}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
