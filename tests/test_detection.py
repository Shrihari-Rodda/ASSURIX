"""Runner integration regressions: placeholder names and execution order."""

from backend.ai import planner
from backend.engine import runner


def test_bola_endpoint_placeholder_names_are_normalized():
    entry = runner._normalize_entry(
        {"template": "bola_swap_id", "endpoint": "GET /transactions/{tx_id}"}
    )
    assert entry["endpoint"] == "/transactions/{id}"


def test_rate_limit_executes_last_but_results_keep_plan_order(monkeypatch):
    calls = []

    def fake(name):
        def run(**kwargs):
            calls.append(name)
            return {
                "test_id": name,
                "endpoint": kwargs.get("endpoint", ""),
                "status": "passed",
                "severity": "Info",
                "request": {},
                "response": {},
                "message": "ok",
                "evidence": {},
            }

        return run

    monkeypatch.setattr(runner, "run_rate_limit_test", fake("RATE-001"))
    monkeypatch.setattr(runner, "run_mass_assign_test", fake("MASS-001"))
    monkeypatch.setattr(runner, "run_bola_test", fake("BOLA-001"))

    creds = {
        "user_a": {"username": "alice", "password": "alice123", "transaction_id": 1},
        "user_b": {"username": "bob", "password": "bob123", "transaction_id": 2},
        "user": {"username": "alice", "password": "alice123"},
    }
    results = runner.run_plan(
        ["rate_limit_burst", "mass_assignment", "bola_swap_id"],
        "http://127.0.0.1:8001",
        creds,
    )
    assert calls == ["BOLA-001", "MASS-001", "RATE-001"]
    assert [r["test_id"] for r in results] == ["RATE-001", "MASS-001", "BOLA-001"]


def test_planner_baseline_headers_once_and_auth_concrete_only():
    summary = [
        {"id": "GET /profile", "params": [], "auth": True, "summary": ""},
        {"id": "PUT /profile", "params": [], "auth": True, "summary": ""},
        {"id": "GET /transactions/{transaction_id}", "params": ["transaction_id"], "auth": True, "summary": ""},
        {"id": "GET /search", "params": ["q"], "auth": False, "summary": ""},
    ]
    tests = planner.baseline_tests(summary)
    headers = [t for t in tests if t.template == "security_headers"]
    auth = [t for t in tests if t.template == "auth_missing_token"]
    assert len(headers) == 1
    assert [t.endpoint for t in auth] == ["GET /profile"]
