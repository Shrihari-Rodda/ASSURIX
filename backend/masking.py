"""Secret masking and untrusted-data wrapping helpers.

Applied before storage, before any API response and before anything is sent
to an LLM. All functions are pure and idempotent: masking an already-masked
value returns it unchanged.
"""

import json
import re
from typing import Any

MASK = "***MASKED***"

# Dict keys whose whole value is always masked (case-insensitive).
SENSITIVE_KEYS = {
    "authorization", "cookie", "set-cookie", "password", "token",
    "secret", "api_key", "x-api-key",
}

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
    return MASK if _luhn_ok(match.group(0)) else match.group(0)


def mask_text(s: str) -> str:
    """Mask secrets inside a text string. Idempotent.

    Covers Authorization/Bearer tokens, JWTs, password/secret/api_key/token
    values in JSON or form text, Cookie/Set-Cookie header values, and
    13-19 digit card-like numbers that pass a Luhn check.
    """
    if not isinstance(s, str) or not s:
        return s
    out = _JWT_RE.sub(MASK, s)
    out = _COOKIE_HDR_RE.sub(r"\g<1>: " + MASK, out)
    out = _BEARER_RE.sub(r"\g<1> " + MASK, out)
    out = _SECRET_KV_RE.sub(r"\g<1>" + MASK, out)
    out = _CARD_RE.sub(_card_sub, out)
    return out


def mask(obj: Any) -> Any:
    """Recursively mask all strings in a JSON-like structure.

    String values of sensitive dict keys (authorization, cookie, set-cookie,
    password, token, secret, api_key, x-api-key) are replaced wholesale;
    every other string passes through mask_text.
    """
    if isinstance(obj, dict):
        out = {}
        for key, value in obj.items():
            if (
                isinstance(key, str)
                and key.lower() in SENSITIVE_KEYS
                and isinstance(value, str)
            ):
                out[key] = MASK
            else:
                out[key] = mask(value)
        return out
    if isinstance(obj, list):
        return [mask(item) for item in obj]
    if isinstance(obj, str):
        return mask_text(obj)
    return obj


def wrap_untrusted(obj: Any, limit: int = 1500) -> str:
    """Mask, truncate and wrap target data for safe inclusion in LLM prompts.

    Strips any "<evidence>" tags found in the data so the target cannot
    forge or break out of the delimiters, then wraps the result in fresh
    <evidence>...</evidence> markers.
    """
    text = json.dumps(mask(obj), ensure_ascii=False, default=str)
    text = text.replace("<evidence>", "").replace("</evidence>", "")
    if len(text) > limit:
        text = text[:limit] + " [truncated]"
    return f"<evidence>{text}</evidence>"
