"""Coverage matrix for the 20 OWASP controls.

Aggregates findings and planned tests into one honest status per control:
passed, failed, partial, not_tested (with reason) or not_applicable
(with reason). Full black-box automation is only possible for some
controls; the rest are reported as not tested, never faked as passed.
"""

from typing import Any, Optional

from backend.models import CONTROLS, TEMPLATE_CONTROLS

# Controls that cannot be verified from outside the system.
OUT_OF_SCOPE_REASON = {
    "A08": "Build and update pipeline is outside black-box scope",
    "A09": "Server-side logging cannot be observed from outside",
    "API10": "Requires visibility into third-party API use",
}


def _val(obj: Any, key: str, default: Any = None) -> Any:
    """Read a field from either a dict or an object."""
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def compute_coverage(findings: Any = None,
                     planned_tests: Any = None) -> dict:
    """Return a status entry for each of the 20 control IDs.

    Logic per control: any failed finding -> failed; passed with no
    failed/error -> passed; mix of passed and error/not_tested -> partial;
    no results at all -> not_tested with a reason.
    """
    findings = list(findings or [])
    planned = list(planned_tests or [])

    bucket: dict[str, list] = {cid: [] for cid in CONTROLS}
    tests: dict[str, list[str]] = {cid: [] for cid in CONTROLS}

    # A finding contributes to every control its template maps to.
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

    for f in findings:
        test_id = _val(f, "test_id") or ""
        template_name = test_id_to_template.get(test_id, test_id)
        controls = TEMPLATE_CONTROLS.get(template_name) or [_val(f, "control")]
        for cid in controls:
            if cid in bucket:
                bucket[cid].append(f)
                if test_id and test_id not in tests[cid]:
                    tests[cid].append(test_id)

    # Planned tests show up as "planned" even before/without results.
    for pt in planned:
        test_id = _val(pt, "template") or ""
        targets = TEMPLATE_CONTROLS.get(test_id, [])
        owasp = _val(pt, "owasp")
        if owasp and owasp in CONTROLS and owasp not in targets:
            targets = targets + [owasp]
        for cid in targets:
            if cid in tests and test_id and test_id not in tests[cid]:
                tests[cid].append(test_id)

    result: dict[str, dict] = {}
    for cid, name in CONTROLS.items():
        group = bucket[cid]
        statuses = [_val(f, "status") for f in group]
        finding_ids = [str(_val(f, "id")) for f in group]

        if cid in OUT_OF_SCOPE_REASON:
            # Not reachable by black-box templates; report honestly.
            status, reason = "not_applicable", OUT_OF_SCOPE_REASON[cid]
        elif not group:
            status = "not_tested"
            reason = "No test run for this control"
        elif "failed" in statuses:
            n_failed = statuses.count("failed")
            status = "failed"
            reason = f"{n_failed} test result(s) failed for this control"
        elif "passed" in statuses:
            if any(s in ("error", "not_tested") for s in statuses):
                status = "partial"
                reason = ("Some checks passed but others errored or were "
                          "not completed")
            else:
                status = "passed"
                reason = "All automated checks for this control passed"
        else:
            # Only error / not_tested results.
            status = "not_tested"
            reason = ("Automated checks for this control errored or did "
                      "not complete")

        result[cid] = {
            "status": status,
            "name": name,
            "tests": tests[cid],
            "finding_ids": finding_ids,
            "reason": reason,
        }
    return result
