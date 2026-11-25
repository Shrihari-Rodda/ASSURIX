"""Deterministic injection test template for ASSURIX.

The test targets the demo application's ``/search`` endpoint with two bounded
probes:

1. Reflected XSS: a harmless script marker is reflected only when the HTML
   response contains it unescaped. JavaScript is never executed.
2. SQL error leakage: a single-quote probe is checked for clear database
   error messages. Reflected input alone is never treated as SQL injection,
   and no extraction, bypass, modification or destructive SQL is attempted.

Standalone interface:
    run_injection_test(
        base_url="http://127.0.0.1:8001",
        endpoint="/search",
    )

The returned dictionary contains ``test_id``, ``endpoint``, ``status``,
``severity``, ``request``, ``response``, ``message`` and ``evidence``.
``status`` is one of ``vulnerable``, ``passed`` or ``error``. The top-level
``request`` and ``response`` describe the decisive probe; ``evidence``
reports the XSS and SQL error-leakage probes separately.

Local demo example:
    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    python -m backend.engine.templates.injection

With FIXED=0 the example reports ``vulnerable`` because the marker is
reflected unescaped. Restart the demo with FIXED=1 and the same example
reports ``passed`` because the marker is escaped. The demo has no SQL
database, so the SQL probe passes in both modes.
"""

from __future__ import annotations

import html
import json
import os
from collections.abc import Mapping
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import requests

TEST_ID = "INJ-001"
DEFAULT_ENDPOINT = "/search"
DEFAULT_QUERY_PARAM = "q"
XSS_MARKER = "<script>alert(1)</script>"
SQL_PROBE = "'"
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

_DATABASE_ERROR_SIGNATURES = (
    "database error",
    "mysql",
    "odbc",
    "operationalerror",
    "ora-",
    "pg_query",
    "psycopg",
    "sql syntax",
    "sqlite3.",
    "sqlstate",
    "syntax error",
    "unclosed quotation",
    "unterminated quoted string",
)

JsonDict = dict[str, Any]


def run_injection_test(
    base_url: str,
    endpoint: str = DEFAULT_ENDPOINT,
    *,
    query_param: str = DEFAULT_QUERY_PARAM,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    session: requests.Session | None = None,
) -> JsonDict:
    """Run deterministic reflected-XSS and SQL error-leakage probes.

    Args:
        base_url: Authorized target base URL, for example
            ``http://127.0.0.1:8001``.
        endpoint: Search endpoint to test. Defaults to ``/search``.
        query_param: Query parameter carrying the probe input. Defaults to
            ``q``, matching the demo application.
        timeout: Per-request timeout in seconds, capped at 30 seconds.
        session: Optional ``requests.Session`` supplied by the runner.

    Returns:
        A structured result dictionary. The SQL probe reports database
        error leakage only; it does not confirm SQL injection.
    """
    endpoint_label = endpoint or DEFAULT_ENDPOINT

    if timeout <= 0:
        return _result(
            endpoint_label, "error", "Timeout must be positive.", {}, None
        )
    if not query_param or not str(query_param).strip():
        return _result(
            endpoint_label, "error", "query_param is required.", {}, None
        )
    bounded_timeout = min(float(timeout), MAX_TIMEOUT_SECONDS)

    try:
        url = _build_url(base_url, endpoint_label)
    except ValueError as exc:
        return _result(endpoint_label, "error", str(exc), {}, None)

    owns_session = session is None
    http = session or requests.Session()
    http.headers.update({"User-Agent": "ASSURIX-INJ/1.0"})

    try:
        xss = _get(http, url, {query_param: XSS_MARKER}, bounded_timeout)
        xss_status, xss_detail = _classify_xss(xss)

        sql = _get(http, url, {query_param: SQL_PROBE}, bounded_timeout)
        sql_status, sql_detail, matched_signatures = _classify_sql(sql)

        evidence: JsonDict = {
            "reflected_xss": {
                "status": xss_status,
                "probe": XSS_MARKER,
                "reflected_unescaped": XSS_MARKER in xss["text"],
                "reflected_escaped": html.escape(XSS_MARKER) in xss["text"],
                "detail": xss_detail,
                "request": xss["evidence"]["request"],
                "response": xss["evidence"]["response"],
            },
            "sql_error_leakage": {
                "status": sql_status,
                "probe": SQL_PROBE,
                "matched_signatures": matched_signatures,
                "detail": sql_detail,
                "request": sql["evidence"]["request"],
                "response": sql["evidence"]["response"],
            },
        }

        if xss_status == "vulnerable":
            return _result(
                endpoint_label,
                "vulnerable",
                "Reflected XSS marker was returned unescaped in the HTML response.",
                evidence,
                xss,
            )
        if sql_status == "vulnerable":
            return _result(
                endpoint_label,
                "vulnerable",
                "SQL probe returned a database error message, indicating "
                "error leakage. This does not by itself confirm SQL injection.",
                evidence,
                sql,
                severity="Medium",
            )
        if xss_status == "error" or sql_status == "error":
            decisive = xss if xss_status == "error" else sql
            problems = []
            if xss_status == "error":
                problems.append(f"XSS probe: {xss_detail}")
            if sql_status == "error":
                problems.append(f"SQL probe: {sql_detail}")
            return _result(
                endpoint_label,
                "error",
                "Injection test was inconclusive: " + "; ".join(problems) + ".",
                evidence,
                decisive,
            )

        return _result(
            endpoint_label,
            "passed",
            "XSS marker was not reflected unescaped and the SQL probe "
            "returned no database error messages.",
            evidence,
            xss,
        )
    finally:
        if owns_session:
            http.close()


def _classify_xss(result: JsonDict) -> tuple[str, str]:
    if result["error"]:
        return "error", f"request failed ({result['error']})"
    if result["status_code"] != 200:
        return "error", f"unexpected HTTP {result['status_code']}"
    if not result["text"]:
        return "error", "response body was empty"

    content_type = result["content_type"].lower()
    if XSS_MARKER in result["text"]:
        if "text/html" in content_type:
            return "vulnerable", "marker reflected unescaped in HTML"
        return "error", "marker reflected in a non-HTML response"
    if html.escape(XSS_MARKER) in result["text"]:
        return "passed", "marker reflected in escaped form"
    return "passed", "marker was not reflected unescaped"


def _classify_sql(result: JsonDict) -> tuple[str, str, list[str]]:
    if result["error"]:
        return "error", f"request failed ({result['error']})", []

    body_lower = result["text"].lower()
    matched = [
        signature
        for signature in _DATABASE_ERROR_SIGNATURES
        if signature in body_lower
    ]
    if matched:
        return "vulnerable", "database error message detected", matched
    if result["status_code"] in {200, 400, 422}:
        return "passed", "no database error message detected", []
    return "error", f"unexpected HTTP {result['status_code']}", []


def _result(
    endpoint: str,
    status: str,
    message: str,
    evidence: JsonDict,
    decisive: JsonDict | None,
    severity: str | None = None,
) -> JsonDict:
    decisive_evidence = decisive["evidence"] if decisive else {}
    return {
        "test_id": TEST_ID,
        "endpoint": endpoint,
        "status": status,
        "severity": severity or ("High" if status == "vulnerable" else "Info"),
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
    params: Mapping[str, str],
    timeout: float,
) -> JsonDict:
    headers = {"Accept": "text/html, application/json"}
    evidence_url = f"{url}?{urlencode(params)}"
    request_evidence = _request_evidence(evidence_url, headers)
    try:
        response = session.get(url, params=params, headers=headers, timeout=timeout)
    except requests.RequestException as exc:
        return {
            "status_code": None,
            "text": "",
            "content_type": "",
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

    return {
        "status_code": response.status_code,
        "text": response.text,
        "content_type": response.headers.get("content-type", ""),
        "error": None,
        "evidence": {
            "request": request_evidence,
            "response": _response_evidence(response),
        },
    }


def _request_evidence(url: str, headers: Mapping[str, str]) -> JsonDict:
    return {
        "method": "GET",
        "url": _sanitize_url(url),
        "headers": _sanitize_headers(headers),
    }


def _response_evidence(response: requests.Response) -> JsonDict:
    return {
        "status_code": response.status_code,
        "headers": _sanitize_headers(response.headers),
        "body": response.text[:MAX_BODY_CHARS],
    }


def _sanitize_headers(headers: Mapping[str, Any]) -> JsonDict:
    sanitized: JsonDict = {}
    for key, value in headers.items():
        key_text = str(key)
        sanitized[key_text] = (
            REDACTED if _is_sensitive_key(key_text) else str(value)
        )
    return sanitized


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
    result = run_injection_test(
        base_url=os.getenv("BASE_URL", "http://127.0.0.1:8001"),
        endpoint="/search",
    )
    print(json.dumps(result, indent=2))
