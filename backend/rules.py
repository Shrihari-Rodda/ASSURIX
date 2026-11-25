"""Deterministic release rule engine. NO AI anywhere in this module.

The GO / NO-GO decision is computed only from stored test results and the
coverage matrix, using the policy in policy.json. Reasons are written in
plain language a non-technical release manager can read.
"""

import json
from pathlib import Path
from typing import Any, Optional

POLICY_FILE = Path(__file__).resolve().parent.parent / "policy.json"

DEFAULT_POLICY: dict = {
    "block_on_severity": ["Critical", "High"],
    "mandatory_controls": ["A01", "API1", "API5", "A07", "API2"],
    "block_on_medium_for_endpoints_matching": [
        "/payments", "/refunds", "/transactions",
    ],
    "warn_on_untested": True,
}


def ensure_default_policy(path: Optional[Path] = None) -> Path:
    """Create the default policy.json at the repo root if it does not exist."""
    target = path or POLICY_FILE
    if not target.exists():
        target.write_text(
            json.dumps(DEFAULT_POLICY, indent=2), encoding="utf-8"
        )
    return target


def _val(obj: Any, key: str, default: Any = None) -> Any:
    """Read a field from either a dict or an object (engine results vary)."""
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def decide(findings: Any, coverage: dict, policy: dict) -> dict:
    """Compute the GO / NO-GO decision from findings + coverage + policy.

    NO-GO when: (1) a failed finding has a blocked severity, (2) a mandatory
    control is failed or not_tested, or (3) a failed Medium finding targets a
    payment endpoint. Otherwise GO, with warnings for open lower-severity
    findings, errored checks and untested controls.
    """
    merged = {**DEFAULT_POLICY, **(policy or {})}
    blocked = set(merged["block_on_severity"])
    patterns = merged["block_on_medium_for_endpoints_matching"]
    mandatory = merged["mandatory_controls"]
    warn_untested = bool(merged.get("warn_on_untested", True))
    findings = list(findings or [])
    coverage = coverage or {}

    reasons: list[str] = []
    triggered: list[str] = []

    # Rule 1: any failed finding with a blocked (Critical/High) severity.
    r1 = [
        f for f in findings
        if _val(f, "status") == "failed" and _val(f, "severity") in blocked
    ]
    if r1:
        ids = ", ".join(str(_val(f, "id")) for f in r1)
        triggered.append("rule1_critical_or_high_failed")
        reasons.append(
            f"Rule 1: release blocked - {len(r1)} critical/high severity "
            f"test(s) failed ({ids}). These must be fixed before release."
        )

    # Rule 2: a mandatory control failed, errored, or was not tested at all.
    for cid in mandatory:
        entry = coverage.get(cid) or {}
        status = entry.get("status") or "not_tested"
        if status not in ("passed", "not_applicable"):
            name = entry.get("name") or cid
            triggered.append(f"rule2_mandatory_{cid}")
            reasons.append(
                f"Rule 2: release blocked - mandatory control {cid} "
                f"({name}) is '{status}'. Access control and authentication "
                "must be tested and pass before release."
            )

    # Rule 3: a failed Medium finding on a payment endpoint.
    r3 = [
        f for f in findings
        if _val(f, "status") == "failed" and _val(f, "severity") == "Medium"
        and any(p in (_val(f, "endpoint") or "") for p in patterns)
    ]
    if r3:
        ids = ", ".join(str(_val(f, "id")) for f in r3)
        triggered.append("rule3_payment_medium_failed")
        reasons.append(
            f"Rule 3: release blocked - {len(r3)} medium severity "
            f"problem(s) on payment endpoints ({ids}). Money-handling "
            "features must be clean before release."
        )

    decision = "NO-GO" if triggered else "GO"
    warnings: list[str] = []

    if decision == "GO":
        open_lower = [
            f for f in findings
            if _val(f, "status") == "failed"
            and _val(f, "severity") in ("Medium", "Low")
        ]
        if open_lower:
            labelled = ", ".join(
                f"{_val(f, 'id')} ({_val(f, 'severity')})" for f in open_lower
            )
            warnings.append(
                f"{len(open_lower)} lower severity finding(s) remain open "
                f"({labelled}); review before release."
            )

    errored = [f for f in findings if _val(f, "status") == "error"]
    if errored:
        warnings.append(
            f"{len(errored)} check(s) errored and produced no verdict "
            f"({', '.join(str(_val(f, 'id')) for f in errored)})."
        )

    if warn_untested:
        untested = sorted(
            cid for cid, entry in coverage.items()
            if (entry or {}).get("status") == "not_tested"
        )
        if untested:
            warnings.append(
                "Controls not tested in this run: "
                f"{', '.join(untested)}. Untested is not proof of compliance."
            )

    return {
        "decision": decision,
        "reasons": reasons,
        "triggered_rules": triggered,
        "warnings": warnings,
        "finding_ids": sorted({str(_val(f, "id")) for f in r1 + r3}),
    }
