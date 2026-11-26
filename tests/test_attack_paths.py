"""Attack-path engine tests: paths come only from failed findings."""

from backend.attack_paths import build_attack_paths
from backend.models import Finding


def _finding(fid: str, test_id: str, endpoint: str, status: str = "failed",
             severity: str = "High") -> Finding:
    return Finding(
        id=fid,
        run_id=1,
        control="API1",
        test_id=test_id,
        endpoint=endpoint,
        status=status,  # type: ignore[arg-type]
        severity=severity,  # type: ignore[arg-type]
        title="Test finding",
        remediation="Fix the control.",
        request={"method": "GET", "url": endpoint},
        response={"status_code": 200 if status == "failed" else 403, "body": "owner=2 amount=100"},
        evidence={"status_code": 200 if status == "failed" else 403},
        message="Stored evidence confirms the behaviour.",
        timestamp="2026-11-26T00:00:00Z",
    )


def test_bola_path_is_generated_from_failed_finding():
    payload = build_attack_paths(1, [_finding("F-01", "BOLA-001", "GET /transactions/{id}")])
    assert payload["summary"]["total_paths"] == 1
    path = payload["paths"][0]
    assert path["status"] == "confirmed_components"
    assert path["finding_ids"] == ["F-01"]
    assert path["risk_level"] in {"High", "Critical"}
    assert any(node["kind"] == "vulnerability" for node in payload["nodes"])


def test_no_failed_findings_means_no_paths():
    payload = build_attack_paths(1, [_finding("F-01", "BOLA-001", "GET /transactions/{id}", status="passed")])
    assert payload["summary"]["total_paths"] == 0
    assert payload["paths"] == []


def test_auth_and_bfla_create_potential_chain():
    payload = build_attack_paths(1, [
        _finding("F-01", "AUTH-001", "GET /profile"),
        _finding("F-02", "BFLA-001", "GET /admin/users"),
    ])
    chain = [p for p in payload["paths"] if p["id"] == "path-auth-admin-chain"]
    assert chain
    assert chain[0]["status"] == "potential"
    assert chain[0]["finding_ids"] == ["F-01", "F-02"]
