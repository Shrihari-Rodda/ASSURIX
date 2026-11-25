"""Run-to-run diff of failed findings (retest comparison).

Compares findings between runs:
- fixed:      failed before, and confirmed passed in current run with valid evidence
- still_open: failed in both runs (current run's ids)
- new:        failed now, but not failed before (current run's ids)
"""

from typing import Any

_KEY = ("test_id", "endpoint")


def _val(obj: Any, key: str, default: Any = None) -> Any:
    """Read a field from either a dict or an object."""
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _by_key_and_status(findings: Any) -> tuple[dict, dict]:
    """Map (test_id, endpoint) -> [finding ids] for failed and passed findings."""
    failed: dict = {}
    passed: dict = {}
    for f in findings or []:
        status = _val(f, "status")
        key = (_val(f, "test_id"), _val(f, "endpoint"))
        if status == "failed":
            failed.setdefault(key, []).append(str(_val(f, "id")))
        elif status == "passed":
            passed.setdefault(key, []).append(str(_val(f, "id")))
    return failed, passed


def diff(prev_findings: Any, curr_findings: Any) -> dict:
    """Compare failed findings between the previous and the current run.

    Only marks a test as fixed when there is valid evidence that the previously
    failing test now passes in the current run. Tests that were skipped, errored,
    or not executed must not be marked fixed.
    """
    prev_failed, _ = _by_key_and_status(prev_findings)
    curr_failed, curr_passed = _by_key_and_status(curr_findings)

    # Fixed ONLY if it failed previously AND passed in current run (and is not still failing)
    fixed = [fid for key, fids in prev_failed.items()
             if key in curr_passed and key not in curr_failed
             for fid in fids]
    still_open = [fid for key, fids in curr_failed.items() if key in prev_failed
                  for fid in fids]
    new = [fid for key, fids in curr_failed.items() if key not in prev_failed
           for fid in fids]

    return {
        "fixed": fixed,
        "still_open": still_open,
        "new": new,
        "summary": {
            "fixed": len(fixed),
            "still_open": len(still_open),
            "new": len(new),
        },
    }
