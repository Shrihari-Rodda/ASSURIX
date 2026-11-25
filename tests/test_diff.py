"""Unit tests for run-to-run comparison and diffing."""

from backend.diff import diff


def test_diff_fixed_only_with_valid_passed_evidence():
    prev = [
        {"id": "F-01", "test_id": "BOLA-001", "endpoint": "/transactions/{id}", "status": "failed"},
        {"id": "F-02", "test_id": "BFLA-001", "endpoint": "/admin/users", "status": "failed"},
    ]
    # Current run: BOLA passes, BFLA still fails
    curr = [
        {"id": "F-10", "test_id": "BOLA-001", "endpoint": "/transactions/{id}", "status": "passed"},
        {"id": "F-11", "test_id": "BFLA-001", "endpoint": "/admin/users", "status": "failed"},
    ]
    res = diff(prev, curr)
    assert res["fixed"] == ["F-01"]
    assert res["still_open"] == ["F-11"]
    assert res["new"] == []
    assert res["summary"]["fixed"] == 1
    assert res["summary"]["still_open"] == 1
    assert res["summary"]["new"] == 0


def test_diff_skipped_or_errored_test_not_marked_fixed():
    prev = [
        {"id": "F-01", "test_id": "AUTH-001", "endpoint": "/profile", "status": "failed"},
        {"id": "F-02", "test_id": "RATE-001", "endpoint": "/login", "status": "failed"},
    ]
    # Current run: AUTH errored, RATE was not run/tested at all
    curr = [
        {"id": "F-10", "test_id": "AUTH-001", "endpoint": "/profile", "status": "error"},
    ]
    res = diff(prev, curr)
    # Neither should be marked fixed!
    assert res["fixed"] == []
    assert res["summary"]["fixed"] == 0
    assert res["new"] == []


def test_diff_new_vulnerabilities():
    prev = [
        {"id": "F-01", "test_id": "BOLA-001", "endpoint": "/transactions/{id}", "status": "passed"},
    ]
    curr = [
        {"id": "F-10", "test_id": "BOLA-001", "endpoint": "/transactions/{id}", "status": "passed"},
        {"id": "F-11", "test_id": "INJ-001", "endpoint": "/search", "status": "failed"},
    ]
    res = diff(prev, curr)
    assert res["fixed"] == []
    assert res["still_open"] == []
    assert res["new"] == ["F-11"]
    assert res["summary"]["new"] == 1


def test_diff_summary_matches_entries():
    prev = [
        {"id": "F-01", "test_id": "T1", "endpoint": "/e1", "status": "failed"},
        {"id": "F-02", "test_id": "T2", "endpoint": "/e2", "status": "failed"},
    ]
    curr = [
        {"id": "F-03", "test_id": "T1", "endpoint": "/e1", "status": "passed"},
        {"id": "F-04", "test_id": "T2", "endpoint": "/e2", "status": "failed"},
        {"id": "F-05", "test_id": "T3", "endpoint": "/e3", "status": "failed"},
    ]
    res = diff(prev, curr)
    assert len(res["fixed"]) == res["summary"]["fixed"] == 1
    assert len(res["still_open"]) == res["summary"]["still_open"] == 1
    assert len(res["new"]) == res["summary"]["new"] == 1
