"""Run-to-run diff of failed findings (retest comparison).

Compares only FAILED findings, keyed by (test_id, endpoint):
- fixed:      failed before, not failed now (previous run's ids)
- still_open: failed in both runs (current run's ids)
- new:        failed now only (current run's ids)
"""

from typing import Any

_KEY = ("test_id", "endpoint")


def _val(obj: Any, key: str, default: Any = None) -> Any:
    """Read a field from either a dict or an object."""
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _failed_by_key(findings: Any) -> dict:
    """Map (test_id, endpoint) -> [finding ids] over failed findings only."""
    out: dict = {}
    for f in findings or []:
        if _val(f, "status") != "failed":
            continue
        key = (_val(f, "test_id"), _val(f, "endpoint"))
        out.setdefault(key, []).append(str(_val(f, "id")))
    return out


def diff(prev_findings: Any, curr_findings: Any) -> dict:
    """Compare failed findings between the previous and the current run."""
    prev = _failed_by_key(prev_findings)
    curr = _failed_by_key(curr_findings)

    fixed = [fid for key, fids in prev.items() if key not in curr
             for fid in fids]
    still_open = [fid for key, fids in curr.items() if key in prev
                  for fid in fids]
    new = [fid for key, fids in curr.items() if key not in prev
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
