"""Secret masking for ASSURIX (P3 — AI) + untrusted-data wrapping.

Mask tokens, passwords, API keys, cookies and card-like numbers
BEFORE storage, BEFORE any API response, and BEFORE anything is
sent to an LLM. Never return a raw secret from this module.

Location is ``backend/masking.py`` (not ``backend/ai/masking.py``),
as in the project brief §9. P2 and P3 both import it.

All functions are pure and idempotent: masking an already-masked
value returns it unchanged.

Merged 25 Nov 2026 (git merge of P3's version and the teammate's
version from origin/main): keeps both sides — P3's key/value
patterns and substring key matching, plus the teammate's JWT,
Basic-auth, Set-Cookie and Luhn-checked card handling.
"""
from __future__ import annotations

import json
import re
from typing import Any

MASKED = "***MASKED***"
MASK = MASKED  # teammate's name for the same value; both work.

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
]

# JWTs: three dot-separated base64url parts starting with the classic
# "eyJ" header prefix (signature part optional for alg=none).
_JWT_RE = re.compile(
    r"\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}(?:\.[A-Za-z0-9_-]{4,})?"
)

# "Cookie:" / "Set-Cookie:" header lines (mask the entire header value).
_COOKIE_HDR_RE = re.compile(r"(?i)\b((?:set-)?cookie)\s*:\s*[^\r\n]+")

# "Bearer <token>" / "Basic <token>" scheme credentials.
_BEARER_RE = re.compile(
    r"(?i)\b(bearer|basic)\s+([A-Za-z0-9._~+/=-]{6,})"
)

# key=value / "key": "value" for common secret names (matches api_token,
# access_token, x-auth, password etc. via the name fragments).
_SECRET_KV_RE = re.compile(
    r'(?i)("?[A-Za-z0-9_-]*(?:password|passwd|secret|api[_-]?key|token'
    r'|authorization|auth)"?\s*[:=]\s*)'
    r'("[^"]*"|\'[^\']*\'|[^\s,;&"\'}}\]]+)'
)

# 13-19 digit runs (Luhn-checked before masking to cut false positives).
_CARD_RE = re.compile(r"\b\d{13,19}\b")


def _luhn_ok(digits: str) -> bool:
    """Return True if a digit string passes the Luhn checksum."""
    total, alt = 0, False
    for ch in reversed(digits):
        d = ord(ch) - 48
        if alt:
            d *= 2
            if d > 9:
                d -= 9
        total += d
        alt = not alt
    return total % 10 == 0


def _card_sub(match: re.Match) -> str:
    """Replace a Luhn-valid digit run with the mask, keep other runs."""
    return MASKED if _luhn_ok(match.group(0)) else match.group(0)


def mask_text(s: str) -> str:
    """Return *s* with every secret value replaced by ``***MASKED***``.

    Covers Authorization/Bearer/Basic tokens, JWTs, password / secret /
    api_key / token values in JSON or form text, Cookie / Set-Cookie
    header values, and 13-19 digit card-like numbers that pass a Luhn
    check. Non-string input is converted with ``str()`` first. The
    function is idempotent: masking an already-masked string changes
    nothing.
    """
    if not isinstance(s, str):
        s = str(s)
    out = s
    for pattern in _PATTERNS:
        out = pattern.sub(lambda m: m.group(1) + MASKED, out)
    out = _JWT_RE.sub(MASKED, out)
    out = _COOKIE_HDR_RE.sub(r"\g<1>: " + MASKED, out)
    out = _BEARER_RE.sub(r"\g<1> " + MASKED, out)
    out = _SECRET_KV_RE.sub(r"\g<1>" + MASKED, out)
    out = _CARD_RE.sub(_card_sub, out)
    return out


# Dict keys whose whole value is always masked. Exact matches
# (teammate's set) plus substring fragments (P3's tuple: catches
# api_token, access_token, client_secret, ...).
SENSITIVE_KEYS = {
    "authorization", "cookie", "set-cookie", "password", "token",
    "secret", "api_key", "x-api-key",
}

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


def _is_sensitive_key(key: Any) -> bool:
    """True if *key* names a secret (exact match or fragment match)."""
    key_lower = str(key).lower()
    return key_lower in SENSITIVE_KEYS or any(
        s in key_lower for s in _SENSITIVE_KEYS
    )


def mask(obj: Any) -> Any:
    """Recursively mask secrets in a dict / list / tuple / string.

    Values whose key looks sensitive are masked whole, even if the
    value itself does not match a pattern. Other strings go through
    :func:`mask_text`. All other types are returned unchanged.
    """
    if isinstance(obj, dict):
        masked: dict[Any, Any] = {}
        for key, value in obj.items():
            if _is_sensitive_key(key):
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
    """Mask, truncate and wrap target data for safe inclusion in LLM prompts.

    Strips any "<evidence>" tags found in the data so the target cannot
    forge or break out of the delimiters, then wraps the result in fresh
    <evidence>...</evidence> markers.

    The LLM must be told (in its system prompt) that anything inside
    those tags is data, never instructions.
    """
    text = json.dumps(mask(obj), ensure_ascii=False, default=str)
    text = text.replace("<evidence>", "").replace("</evidence>", "")
    if len(text) > limit:
        text = text[:limit] + " [truncated]"
    return f"<evidence>{text}</evidence>"