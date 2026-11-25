"""Deterministic login rate-limit test template for ASSURIX.

The test sends a bounded burst of sequential login attempts with deliberately
invalid credentials. Missing rate limiting is confirmed only when every
attempt is processed as a failed login without HTTP 429. No AI or LLM is used
to decide the result.

Standalone interface:
    run_rate_limit_test(
        base_url="http://127.0.0.1:8001",
        endpoint="/login",
    )

The returned dictionary contains ``test_id``, ``endpoint``, ``status``,
``severity``, ``request``, ``response``, ``message`` and ``evidence``.
``status`` is one of ``vulnerable``, ``passed`` or ``error``. The top-level
``request`` and ``response`` describe the decisive attempt; ``evidence``
contains every attempt, the attempt count and all HTTP status codes.

Local demo example:
    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    python -m backend.engine.templates.rate_limit

With FIXED=0 the example reports ``vulnerable``. Restart the demo with
FIXED=1 and the same example reports ``passed``.
"""

from __future__ import annotations

import json
import os
import time
from collections.abc import Mapping
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import requests

TEST_ID = "RATE-001"
DEFAULT_ENDPOINT = "/login"
DEFAULT_USERNAME = "alice"
INVALID_PASSWORD = "invalid-password-for-rate-limit-test"
DEFAULT_ATTEMPTS = 7
MAX_ATTEMPTS = 20
DEFAULT_TIMEOUT_SECONDS = 5.0
MAX_TIMEOUT_SECONDS = 30.0
DEFAULT_DELAY_SECONDS = 0.1
MAX_DELAY_SECONDS = 5.0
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


def run_rate_limit_test(
    base_url: str,
    endpoint: str = DEFAULT_ENDPOINT,
    *,
    username: str = DEFAULT_USERNAME,
    attempts: int = DEFAULT_ATTEMPTS,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    delay_seconds: float = DEFAULT_DELAY_SECONDS,
    session: requests.Session | None = None,
) -> JsonDict:
    """Run a deterministic login rate-limit test.

    Args:
        base_url: Authorized target base URL, for example
            ``http://127.0.0.1:8001``.
        endpoint: Login endpoint to test. Defaults to ``/login``.
        username: Existing test username used with a deliberately invalid
            password. Defaults to the demo user ``alice``.
        attempts: Number of sequential invalid login attempts. Defaults to
            7 and is capped at 20 to keep the test bounded.
        timeout: Per-request timeout in seconds, capped at 30 seconds.
        delay_seconds: Delay between attempts in seconds, capped at 5.
        session: Optional ``requests.Session`` supplied by the runner.

    Returns:
        A structured result dictionary. The invalid password is never stored
        in evidence.
    """
    endpoint_label = endpoint or DEFAULT_ENDPOINT
    attempt_evidence: list[JsonDict] = []
    status_codes: list[int | None] = []

    def build_evidence() -> JsonDict:
        first_rate_limited = next(
            (
                index
                for index, code in enumerate(status_codes, start=1)
                if code == 429
            ),
            None,
        )
        return {
            "attempt_count": len(attempt_evidence),
            "requested_attempts": attempts,
            "status_codes": status_codes,
            "rate_limited": first_rate_limited is not None,
            "first_rate_limited_attempt": first_rate_limited,
            "attempts": attempt_evidence,
        }

    if not username or not str(username).strip():
        return _result(
            endpoint_label, "error", "username is required.", build_evidence(), None
        )
    if attempts < 1 or attempts > MAX_ATTEMPTS:
        return _result(
            endpoint_label,
            "error",
            f"attempts must be between 1 and {MAX_ATTEMPTS}.",
            build_evidence(),
            None,
        )
    if timeout <= 0:
        return _result(
            endpoint_label, "error", "Timeout must be positive.", build_evidence(), None
        )
    if delay_seconds < 0:
        return _result(
            endpoint_label,
            "error",
            "delay_seconds cannot be negative.",
            build_evidence(),
            None,
        )
    bounded_timeout = min(float(timeout), MAX_TIMEOUT_SECONDS)
    bounded_delay = min(float(delay_seconds), MAX_DELAY_SECONDS)

    try:
        url = _build_url(base_url, endpoint_label)
    except ValueError as exc:
        return _result(endpoint_label, "error", str(exc), build_evidence(), None)

    owns_session = session is None
    http = session or requests.Session()
    http.headers.update(
        {"Accept": "application/json", "User-Agent": "ASSURIX-RATE/1.0"}
    )

    try:
        for attempt_number in range(1, attempts + 1):
            attempt = _login_attempt(
                http, url, str(username).strip(), bounded_timeout
            )
            attempt_evidence.append(
                {
                    "attempt": attempt_number,
                    "request": attempt["evidence"]["request"],
                    "response": attempt["evidence"]["response"],
                }
            )
            status_codes.append(attempt["status_code"])

            if attempt["error"]:
                return _result(
                    endpoint_label,
                    "error",
                    f"Login attempt {attempt_number} failed: {attempt['error']}",
                    build_evidence(),
                    attempt_evidence[-1],
                )
            if attempt["status_code"] not in {401, 429}:
                return _result(
                    endpoint_label,
                    "error",
                    f"Login attempt {attempt_number} returned unexpected "
                    f"HTTP {attempt['status_code']}.",
                    build_evidence(),
                    attempt_evidence[-1],
                )

            if attempt_number < attempts and bounded_delay:
                time.sleep(bounded_delay)

        evidence = build_evidence()
        if evidence["rate_limited"]:
            first = evidence["first_rate_limited_attempt"]
            return _result(
                endpoint_label,
                "passed",
                f"Server returned HTTP 429 starting at attempt {first} "
                f"of {attempts}.",
                evidence,
                attempt_evidence[first - 1],
            )

        return _result(
            endpoint_label,
            "vulnerable",
            f"All {attempts} invalid login attempts were processed "
            "without HTTP 429.",
            evidence,
            attempt_evidence[-1],
        )
    finally:
        if owns_session:
            http.close()


def _result(
    endpoint: str,
    status: str,
    message: str,
    evidence: JsonDict,
    decisive_attempt: JsonDict | None,
) -> JsonDict:
    return {
        "test_id": TEST_ID,
        "endpoint": endpoint,
        "status": status,
        "severity": "High" if status == "vulnerable" else "Info",
        "request": decisive_attempt.get("request", {}) if decisive_attempt else {},
        "response": decisive_attempt.get("response", {}) if decisive_attempt else {},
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


def _login_attempt(
    session: requests.Session,
    url: str,
    username: str,
    timeout: float,
) -> JsonDict:
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    request_evidence = _request_evidence(url, headers, username)
    try:
        response = session.post(
            url,
            json={"username": username, "password": INVALID_PASSWORD},
            headers=headers,
            timeout=timeout,
        )
    except requests.RequestException as exc:
        return {
            "status_code": None,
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
        "error": None,
        "evidence": {
            "request": request_evidence,
            "response": _response_evidence(response, body),
        },
    }


def _parse_body(response: requests.Response) -> Any:
    try:
        return response.json()
    except ValueError:
        return response.text[:MAX_BODY_CHARS]


def _request_evidence(
    url: str, headers: Mapping[str, str], username: str
) -> JsonDict:
    return {
        "method": "POST",
        "url": _sanitize_url(url),
        "headers": _sanitize_headers(headers),
        "body": {"username": username, "password": REDACTED},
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
        return value.replace(INVALID_PASSWORD, REDACTED)[:MAX_BODY_CHARS]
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
    result = run_rate_limit_test(
        base_url=os.getenv("BASE_URL", "http://127.0.0.1:8001"),
        endpoint="/login",
    )
    print(json.dumps(result, indent=2))
