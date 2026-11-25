"""Deterministic missing/invalid authentication test template for ASSURIX.

The test sends two GET requests to a protected endpoint: one without an
Authorization header and one with a clearly invalid bearer token. An
authentication vulnerability is confirmed only when either request returns
HTTP 200 with protected user data. No AI or LLM is used to decide the result.

Standalone interface:
    run_auth_test(
        base_url="http://127.0.0.1:8001",
        endpoint="/profile",
    )

The returned dictionary contains ``test_id``, ``endpoint``, ``status``,
``severity``, ``request``, ``response``, ``message`` and ``evidence``.
``status`` is one of ``vulnerable``, ``passed`` or ``error``. The top-level
``request`` and ``response`` describe the decisive request; ``evidence``
contains both the missing-authentication and invalid-authentication requests.

Local demo example:
    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    python -m backend.engine.templates.auth

With FIXED=0 the example reports ``vulnerable``. Restart the demo with
FIXED=1 and the same example reports ``passed``.
"""

from __future__ import annotations

import json
import os
from collections.abc import Mapping
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import requests

TEST_ID = "AUTH-001"
DEFAULT_ENDPOINT = "/profile"
INVALID_TOKEN = "invalid-token-for-auth-test"
DEFAULT_TIMEOUT_SECONDS = 5.0
MAX_TIMEOUT_SECONDS = 30.0
MAX_BODY_CHARS = 2_000
REDACTED = "[REDACTED]"

_SENSITIVE_KEYS = {
    "access_token",
    "api_key",
    "apikey",
    "authorization",
    "cookie",
    "password",
    "secret",
    "set-cookie",
    "token",
}

JsonDict = dict[str, Any]


def run_auth_test(
    base_url: str,
    endpoint: str = DEFAULT_ENDPOINT,
    *,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    session: requests.Session | None = None,
) -> JsonDict:
    """Run a deterministic missing/invalid authentication test.

    Args:
        base_url: Authorized target base URL, for example
            ``http://127.0.0.1:8001``.
        endpoint: Protected endpoint to test. Defaults to ``/profile``.
        timeout: Per-request timeout in seconds, capped at 30 seconds.
        session: Optional ``requests.Session`` supplied by the runner.

    Returns:
        A structured result dictionary. This function performs only GET
        requests and never modifies user data.
    """
    evidence: JsonDict = {}
    endpoint_label = endpoint or DEFAULT_ENDPOINT

    if timeout <= 0:
        return _result(endpoint_label, "error", "Timeout must be positive.", evidence)
    bounded_timeout = min(float(timeout), MAX_TIMEOUT_SECONDS)

    try:
        url = _build_url(base_url, endpoint_label)
    except ValueError as exc:
        return _result(endpoint_label, "error", str(exc), evidence)

    owns_session = session is None
    http = session or requests.Session()
    http.headers.update(
        {"Accept": "application/json", "User-Agent": "ASSURIX-AUTH/1.0"}
    )

    try:
        missing = _get(http, url, None, bounded_timeout)
        evidence["missing_authentication"] = missing["evidence"]

        invalid = _get(http, url, INVALID_TOKEN, bounded_timeout)
        evidence["invalid_authentication"] = invalid["evidence"]

        missing_outcome = _classify(missing)
        invalid_outcome = _classify(invalid)

        vulnerable_cases = []
        if missing_outcome == "vulnerable":
            vulnerable_cases.append("missing authentication")
        if invalid_outcome == "vulnerable":
            vulnerable_cases.append("an invalid bearer token")

        if vulnerable_cases:
            decisive = missing if missing_outcome == "vulnerable" else invalid
            return _result(
                endpoint_label,
                "vulnerable",
                "Protected user data was returned with "
                + " and ".join(vulnerable_cases)
                + ".",
                evidence,
                decisive,
            )

        if missing_outcome == "passed" and invalid_outcome == "passed":
            return _result(
                endpoint_label,
                "passed",
                "Authentication was correctly enforced for missing and "
                "invalid credentials.",
                evidence,
                missing,
            )

        decisive = missing if missing_outcome == "error" else invalid
        return _result(
            endpoint_label,
            "error",
            _error_message(missing, missing_outcome, invalid, invalid_outcome),
            evidence,
            decisive,
        )
    finally:
        if owns_session:
            http.close()


def _classify(result: JsonDict) -> str:
    if result["error"]:
        return "error"
    if result["status_code"] == 200:
        return "vulnerable" if _contains_user_data(result["body"]) else "error"
    if result["status_code"] in {401, 403}:
        return "passed"
    return "error"


def _error_message(
    missing: JsonDict, missing_outcome: str, invalid: JsonDict, invalid_outcome: str
) -> str:
    problems = []
    if missing_outcome == "error":
        problems.append(f"missing-authentication request {_describe(missing)}")
    if invalid_outcome == "error":
        problems.append(f"invalid-authentication request {_describe(invalid)}")
    return "Authentication test could not be confirmed: " + "; ".join(problems) + "."


def _describe(result: JsonDict) -> str:
    if result["error"]:
        return f"failed ({result['error']})"
    if result["status_code"] == 200:
        return "returned HTTP 200 without protected user data"
    return f"returned unexpected HTTP {result['status_code']}"


def _result(
    endpoint: str,
    status: str,
    message: str,
    evidence: JsonDict,
    decisive: JsonDict | None = None,
) -> JsonDict:
    decisive_evidence = decisive["evidence"] if decisive else {}
    if not decisive_evidence and evidence:
        decisive_evidence = next(iter(evidence.values()))

    return {
        "test_id": TEST_ID,
        "endpoint": endpoint,
        "status": status,
        "severity": "High" if status == "vulnerable" else "Info",
        "request": decisive_evidence.get("request", {}),
        "response": decisive_evidence.get("response", {}),
        "message": message,
        "evidence": evidence,
    }


def _build_url(base_url: str, endpoint: str) -> str:
    if not base_url or not str(base_url).strip():
        raise ValueError("base_url is required.")
    base_parts = urlsplit(str(base_url).strip())
    if base_parts.scheme not in {"http", "https"} or not base_parts.netloc:
        raise ValueError("base_url must be an absolute http or https URL.")
    path = (endpoint or "").strip()
    if not path:
        raise ValueError("endpoint is required.")
    if path.startswith(("http://", "https://")):
        return path
    return f"{str(base_url).rstrip('/')}/{path.lstrip('/')}"


def _get(
    session: requests.Session,
    url: str,
    token: str | None,
    timeout: float,
) -> JsonDict:
    evidence_headers: dict[str, str] = {"Accept": "application/json"}
    send_headers: dict[str, str | None] = {"Accept": "application/json"}
    if token is None:
        # A None value removes any Authorization header inherited from a
        # runner-supplied session, keeping this request unauthenticated.
        send_headers["Authorization"] = None
    else:
        evidence_headers["Authorization"] = f"Bearer {token}"
        send_headers["Authorization"] = f"Bearer {token}"

    request_evidence = _request_evidence("GET", url, evidence_headers)
    try:
        response = session.get(url, headers=send_headers, timeout=timeout)
    except requests.RequestException as exc:
        return {
            "status_code": None,
            "body": None,
            "error": f"{type(exc).__name__}: {exc}",
            "evidence": {
                "request": request_evidence,
                "response": {
                    "status_code": None,
                    "headers": {},
                    "body": {"error": f"{type(exc).__name__}: {exc}"},
                },
            },
        }

    body = _parse_body(response)
    return {
        "status_code": response.status_code,
        "body": body,
        "error": None,
        "evidence": {
            "request": request_evidence,
            "response": _response_evidence(response, body),
        },
    }


def _contains_user_data(body: Any) -> bool:
    """Return True only when the body contains protected user/profile data."""
    if isinstance(body, dict):
        if _is_user_record(body):
            return True
        for key in ("user", "profile", "data"):
            if _is_user_record(body.get(key)):
                return True
    if isinstance(body, list):
        return any(_is_user_record(item) for item in body)
    return False


def _is_user_record(value: Any) -> bool:
    if not isinstance(value, dict):
        return False
    has_identity = bool(value.get("username") or value.get("email"))
    has_account_field = any(
        key in value
        for key in ("id", "full_name", "role", "is_admin", "balance_cents")
    )
    return has_identity and has_account_field


def _parse_body(response: requests.Response) -> Any:
    try:
        return response.json()
    except ValueError:
        return response.text[:MAX_BODY_CHARS]


def _request_evidence(method: str, url: str, headers: Mapping[str, str]) -> JsonDict:
    return {
        "method": method,
        "url": _sanitize_url(url),
        "headers": _sanitize_headers(headers),
    }


def _response_evidence(response: requests.Response, body: Any) -> JsonDict:
    return {
        "status_code": response.status_code,
        "headers": _sanitize_headers(response.headers),
        "body": _sanitize_value(body),
    }


def _sanitize_headers(headers: Mapping[str, Any]) -> JsonDict:
    sanitized: JsonDict = {}
    for key, value in headers.items():
        key_text = str(key)
        sanitized[key_text] = (
            REDACTED if _is_sensitive_key(key_text) else str(value)
        )
    return sanitized


def _sanitize_value(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            str(key): (
                REDACTED
                if _is_sensitive_key(str(key))
                else _sanitize_value(item)
            )
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_sanitize_value(item) for item in value]
    if isinstance(value, str):
        return value.replace(INVALID_TOKEN, REDACTED)[:MAX_BODY_CHARS]
    return value


def _is_sensitive_key(key: str) -> bool:
    normalized = key.strip().lower().replace("-", "_")
    return normalized in _SENSITIVE_KEYS or any(
        marker in normalized
        for marker in ("authorization", "cookie", "password", "secret", "token")
    )


def _sanitize_url(url: str) -> str:
    parts = urlsplit(url)
    netloc = parts.hostname or ""
    if parts.port:
        netloc = f"{netloc}:{parts.port}"
    query = urlencode(
        [
            (key, REDACTED if _is_sensitive_key(key) else value)
            for key, value in parse_qsl(parts.query, keep_blank_values=True)
        ]
    )
    return urlunsplit((parts.scheme, netloc, parts.path, query, ""))


if __name__ == "__main__":
    result = run_auth_test(
        base_url=os.getenv("BASE_URL", "http://127.0.0.1:8001"),
        endpoint="/profile",
    )
    print(json.dumps(result, indent=2))
