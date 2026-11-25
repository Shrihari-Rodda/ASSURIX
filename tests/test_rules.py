"""Unit tests for release decision rules."""

from backend.rules import decide, DEFAULT_POLICY


def test_decide_blocks_on_critical_or_high_failure():
    findings = [
        {"id": "F-01", "status": "failed", "severity": "High", "endpoint": "/transactions/1"},
    ]
    coverage = {
        "A01": {"status": "failed", "name": "Broken Access Control"},
        "API1": {"status": "failed", "name": "BOLA"},
        "API5": {"status": "passed", "name": "BFLA"},
        "A07": {"status": "passed", "name": "Authentication Failures"},
        "API2": {"status": "passed", "name": "Broken Auth"},
    }
    decision = decide(findings, coverage, DEFAULT_POLICY)
    assert decision["decision"] == "NO-GO"
    assert any("Rule 1" in r for r in decision["reasons"])
    assert "F-01" in decision["finding_ids"]


def test_decide_blocks_on_untested_or_partial_mandatory_control():
    # No failed findings, but API1 is not tested
    findings = []
    coverage = {
        "A01": {"status": "passed", "name": "Broken Access Control"},
        "API1": {"status": "not_tested", "name": "BOLA"},
        "API5": {"status": "passed", "name": "BFLA"},
        "A07": {"status": "passed", "name": "Authentication Failures"},
        "API2": {"status": "passed", "name": "Broken Auth"},
    }
    decision = decide(findings, coverage, DEFAULT_POLICY)
    assert decision["decision"] == "NO-GO"
    assert any("Rule 2" in r and "API1" in r for r in decision["reasons"])

    # Partial mandatory control also blocks
    coverage["API1"]["status"] = "partial"
    decision = decide(findings, coverage, DEFAULT_POLICY)
    assert decision["decision"] == "NO-GO"
    assert any("Rule 2" in r and "API1" in r for r in decision["reasons"])


def test_decide_blocks_on_medium_on_payment_endpoint():
    findings = [
        {"id": "F-05", "status": "failed", "severity": "Medium", "endpoint": "POST /payments"},
    ]
    coverage = {
        "A01": {"status": "passed", "name": "Broken Access Control"},
        "API1": {"status": "passed", "name": "BOLA"},
        "API5": {"status": "passed", "name": "BFLA"},
        "A07": {"status": "passed", "name": "Authentication Failures"},
        "API2": {"status": "passed", "name": "Broken Auth"},
    }
    decision = decide(findings, coverage, DEFAULT_POLICY)
    assert decision["decision"] == "NO-GO"
    assert any("Rule 3" in r for r in decision["reasons"])


def test_decide_allows_go_when_all_mandatory_pass_and_no_blocking_severity():
    findings = [
        {"id": "F-08", "status": "passed", "severity": "Info", "endpoint": "/profile"},
        {"id": "F-09", "status": "failed", "severity": "Low", "endpoint": "/help"},
    ]
    coverage = {
        "A01": {"status": "passed", "name": "Broken Access Control"},
        "API1": {"status": "passed", "name": "BOLA"},
        "API5": {"status": "passed", "name": "BFLA"},
        "A07": {"status": "passed", "name": "Authentication Failures"},
        "API2": {"status": "passed", "name": "Broken Auth"},
        "A02": {"status": "not_tested", "name": "Security Misconfiguration"},
    }
    decision = decide(findings, coverage, DEFAULT_POLICY)
    assert decision["decision"] == "GO"
    assert len(decision["reasons"]) == 0
    # Lower severity finding produces warning
    assert any("lower severity" in w for w in decision["warnings"])
    assert any("not tested in this run" in w for w in decision["warnings"])
