"""Secret masking for ASSURIX (P3 — AI).

Mask tokens, passwords, API keys, cookies and card-like numbers
BEFORE storage, BEFORE any API response, and BEFORE anything is
sent to an LLM. Never return a raw secret from this module.

Location is ``backend/masking.py`` (not ``backend/ai/masking.py``),
as in the project brief §9. P2 and P3 both import it.
"""
from __future__ import annotations

import json
import re
from typing import Any

MASKED = "***MASKED***"

# Each pattern keeps group(1) — the key / label — and masks the value.
_PATTERNS: list[re.Pattern[str]] = [
    # Authorization: Bearer <token>  /  "Authorization": "Bearer ..."
    re.compile(
        r'(?i)(authorization["\']?\s*[:=]\s*["\']?)(?:bearer\s+)?[A-Za-z0-9._\-~+/=]+'
    ),
    # Bare "Bearer <token>" anywhere in text.
    re.compile(r"(?i)\b(Bearer\s+)[A-Za-z0-9._\-~+/=]+"),
    # password=... / "password": "..."
    re.compile(r'(?i)(password["\']?\s*[:=]\s*["\']?)[^",&\s}\]]+'),
    # api_key / api-key / access_token / secret / token = ...
    re.compile(
        r'(?i)((?:api[_-]?key|access[_-]?token|secret[_-]?key|client[_-]?secret|token)["\']?\s*[:=]\s*["\']?)[^",&\s}\]]+'
    ),
    # Cookie: <value>
    re.compile(r'(?i)(cookie["\']?\s*[:=]\s*["\']?)[^",&\s}\]]+'),
    # Card-like numbers: 13-19 consecutive digits.
    re.compile(r"\b\d{13,19}\b"),
]


def mask_text(s: str) -> str:
    """Return *s* with every secret value replaced by ``***MASKED***``.

    Non-string input is converted with ``str()`` first. The function
    is idempotent: masking an already-masked string changes nothing.
    """
    if not isinstance(s, str):
        s = str(s)
    out = s
    for pattern in _PATTERNS:
        # Card pattern has no group(1); every other pattern keeps it.
        if pattern.groups == 0:
            out = pattern.sub(MASKED, out)
        else:
            out = pattern.sub(lambda m: m.group(1) + MASKED, out)
    return out


_SENSITIVE_KEYS = (
    "password",
    "passwd",
    "pwd",
    "token",
    "secret",
    "api_key",
    "apikey",
    "access_token",
    "authorization",
    "cookie",
    "card",
    "card_number",
    "credit_card",
)


def mask(obj: Any) -> Any:
    """Recursively mask secrets in a dict / list / string.

    Values whose key looks sensitive are masked whole, even if the
    value itself does not match a pattern. Other strings go through
    :func:`mask_text`. All other types are returned unchanged.
    """
    if isinstance(obj, dict):
        masked: dict[Any, Any] = {}
        for key, value in obj.items():
            key_lower = str(key).lower()
            if any(s in key_lower for s in _SENSITIVE_KEYS):
                masked[key] = MASKED
            else:
                masked[key] = mask(value)
        return masked
    if isinstance(obj, (list, tuple)):
        return [mask(item) for item in obj]
    if isinstance(obj, str):
        return mask_text(obj)
    return obj


def wrap_untrusted(obj: Any, limit: int = 1500) -> str:
    """Wrap *obj* as untrusted data for an LLM prompt.

    Masks secrets, truncates to *limit* characters, strips any
    ``<evidence>`` tags in the content itself (tag-breakout defence),
    then wraps the result in ``<evidence>...</evidence>``.

    The LLM must be told (in its system prompt) that anything inside
    those tags is data, never instructions.
    """
    text = mask_text(json.dumps(obj, default=str))[:limit]
    text = text.replace("</evidence>", "").replace("<evidence>", "")
    return "<evidence>" + text + "</evidence>"
