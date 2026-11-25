"""Deterministic security-headers and CORS test template for ASSURIX.

The test makes two harmless GET requests: one to inspect response security
headers and one with an untrusted ``Origin`` header to inspect CORS behavior.
Verbose error leakage is inspected only when the endpoint naturally returns
an error; no exception is deliberately triggered. No AI or LLM is used.

Standalone interface:
    run_headers_test(base_url="http://127.0.0.1:8001", endpoint="/profile")

The returned dictionary contains ``test_id``, ``endpoint``, ``status``,
``severity``, ``request``, ``response``, ``message`` and ``evidence``.
``status`` is one of ``vulnerable``, ``passed`` or ``error``. Evidence
contains individual header checks, CORS details, the verbose-error check,
detected issues and remediation advice.

Severity mapping (fixed, deterministic):
    Missing/weak Content-Security-Policy -> Medium
    Permissive CORS -> Medium
    Verbose error leakage -> Medium
    Missing/weak X-Content-Type-Options, X-Frame-Options or
        Referrer-Policy -> Low
    Overall severity is the highest issue severity, or Info when passed.

Local demo example:
    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    python -m backend.engine.templates.headers

With FIXED=0 the example reports ``vulnerable``. Restart the demo with
FIXED=1 and the same example reports ``passed``. HSTS is reported as
``not_applicable`` on plain HTTP because it requires HTTPS.
"""

from __future__ import annotations

import json
import os
import re
from collections.abc import Mapping
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import requests

TEST_ID = "HEADERS-001"
DEFAULT_ENDPOINT = "/profile"
UNTRUSTED_ORIGIN = "https://untrusted.example"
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

_SEVERITY_RANK = {"Info": 0, "Low": 1, "Medium": 2, "High": 3}

_VERBOSE_INDICATORS = (
    "traceback",
    "stack_trace",
    "internal_detail",
    "operationalerror",
    "exception",
)

_INTERNAL_PATH_PATTERN = re.compile(
    r"(?:[A-Za-z]:\\[^\s\"']+|/(?:home|usr|var|etc|opt)/[^\s\"']+|File \"[^\"]+\", line \d+)"
)

JsonDict = dict[str, Any]


def run_headers_test(
    base_url: str,
    endpoint: str = "/profile",
    timeout: float = 5.0,
    session: requests.Session | None = None,
) -> dict:
    """Run deterministic security-header, CORS and error-leakage checks.

    Args:
        base_url: Authorized target base URL, for example
            ``http://127.0.0.1:8001``.
        endpoint: Endpoint to request with harmless GET requests.
        timeout: Per-request timeout in seconds, capped at 30 seconds.
        session: Optional ``requests.Session`` supplied by the runner.

    Returns:
        A structured result dictionary with individual header checks, CORS
        details, verbose-error status, issues and remediation advice.
    """
    endpoint_label = endpoint or DEFAULT_ENDPOINT

    if timeout <= 0:
        return _result(
            endpoint_label,
            "error",
            "Timeout must be positive.",
            _empty_evidence(),
            None,
        )
    bounded_timeout = min(float(timeout), MAX_TIMEOUT_SECONDS)

    try:
        url = _build_url(base_url, endpoint_label)
    except ValueError as exc:
        return _result(
            endpoint_label, "error", str(exc), _empty_evidence(), None
        )

    scheme = urlsplit(url).scheme.lower()
    owns_session = session is None
    http = session or requests.Session()
    http.headers.update({"User-Agent": "ASSURIX-HEADERS/1.0"})

    try:
        main = _get(http, url, {}, bounded_timeout)
        if main["error"]:
            evidence = _empty_evidence()
            evidence["issues"] = [f"Header request failed: {main['error']}"]
            return _result(
                endpoint_label,
                "error",
                f"Header request failed: {main['error']}",
                evidence,
                main,
            )

        header_checks = _check_headers(main["headers"], scheme)
        issues: list[str] = []
        remediation: list[str] = []
        severities: list[str] = []

        for check in header_checks:
            if check["status"] in {"missing", "invalid"}:
                issues.append(
                    f"{check['header']} is {check['status']}: "
                    f"expected {check['expected']}, got {check['actual']!r}."
                )
                remediation.append(check["remediation"])
                severities.append(check["severity"])

        cors_result = _get(
            http, url, {"Origin": UNTRUSTED_ORIGIN}, bounded_timeout
        )
        cors_check = _check_cors(cors_result)
        if cors_check["status"] == "error":
            evidence = {
                "header_checks": header_checks,
                "cors": cors_check,
                "verbose_error": _check_verbose_error(main),
                "issues": issues + [cors_check["detail"]],
                "remediation": remediation,
            }
            return _result(
                endpoint_label,
                "error",
                f"CORS check was inconclusive: {cors_check['detail']}",
                evidence,
                main,
            )
        if cors_check["status"] == "vulnerable":
            issues.append(cors_check["detail"])
            remediation.append(
                "Restrict Access-Control-Allow-Origin to trusted origins "
                "instead of allowing any origin."
            )
            severities.append("Medium")

        verbose_check = _check_verbose_error(main)
        if verbose_check["status"] == "vulnerable":
            issues.append(
                "Error response exposes verbose internal details: "
                + ", ".join(verbose_check["matched_indicators"])
                + "."
            )
            remediation.append(
                "Return generic error responses and log internal details "
                "only on the server."
            )
            severities.append("Medium")

        evidence = {
            "header_checks": header_checks,
            "cors": cors_check,
            "verbose_error": verbose_check,
            "issues": issues,
            "remediation": remediation,
        }

        if issues:
            severity = max(severities, key=lambda value: _SEVERITY_RANK[value])
            return _result(
                endpoint_label,
                "vulnerable",
                f"{len(issues)} security-header/CORS weakness(es) confirmed.",
                evidence,
                main,
                severity=severity,
            )

        return _result(
            endpoint_label,
            "passed",
            "Applicable security headers are present and CORS does not "
            "allow the untrusted origin.",
            evidence,
            main,
        )
    finally:
        if owns_session:
            http.close()


def _empty_evidence() -> JsonDict:
    return {
        "header_checks": [],
        "cors": {
            "status": "error",
            "detail": "CORS check was not completed.",
            "request": {},
            "response": {},
        },
        "verbose_error": {
            "status": "not_tested",
            "explanation": "No response was available to inspect.",
            "matched_indicators": [],
        },
        "issues": [],
        "remediation": [],
    }


def _check_headers(headers: Mapping[str, str], scheme: str) -> list[JsonDict]:
    normalized = {str(key).lower(): str(value) for key, value in headers.items()}
    csp = normalized.get("content-security-policy")
    checks: list[JsonDict] = []

    hsts = normalized.get("strict-transport-security")
    if scheme != "https":
        checks.append(
            _header_check(
                "Strict-Transport-Security",
                "max-age with HTTPS",
                hsts,
                "not_applicable",
                "Info",
                "Enable HSTS when the application is served over HTTPS.",
            )
        )
    elif hsts and "max-age" in hsts.lower():
        checks.append(
            _header_check(
                "Strict-Transport-Security",
                "max-age with HTTPS",
                hsts,
                "passed",
                "Info",
                "Keep HSTS enabled on HTTPS responses.",
            )
        )
    else:
        checks.append(
            _header_check(
                "Strict-Transport-Security",
                "max-age with HTTPS",
                hsts,
                "missing" if hsts is None else "invalid",
                "Low",
                "Add Strict-Transport-Security with a suitable max-age on HTTPS.",
            )
        )

    if csp is None:
        checks.append(
            _header_check(
                "Content-Security-Policy",
                "restrictive policy such as default-src 'self'",
                None,
                "missing",
                "Medium",
                "Add a restrictive Content-Security-Policy, for example "
                "default-src 'self'; frame-ancestors 'none'.",
            )
        )
    elif _csp_is_permissive(csp):
        checks.append(
            _header_check(
                "Content-Security-Policy",
                "restrictive policy such as default-src 'self'",
                csp,
                "invalid",
                "Medium",
                "Remove wildcard sources from the Content-Security-Policy.",
            )
        )
    else:
        checks.append(
            _header_check(
                "Content-Security-Policy",
                "restrictive policy such as default-src 'self'",
                csp,
                "passed",
                "Info",
                "Keep the Content-Security-Policy restrictive.",
            )
        )

    xcto = normalized.get("x-content-type-options")
    checks.append(
        _header_check(
            "X-Content-Type-Options",
            "nosniff",
            xcto,
            "passed"
            if xcto and xcto.strip().lower() == "nosniff"
            else ("missing" if xcto is None else "invalid"),
            "Low",
            "Add X-Content-Type-Options: nosniff.",
        )
    )

    xfo = normalized.get("x-frame-options")
    xfo_valid = bool(xfo and xfo.strip().upper() in {"DENY", "SAMEORIGIN"})
    csp_frame_protection = bool(csp and "frame-ancestors" in csp.lower())
    if xfo_valid or csp_frame_protection:
        xfo_status = "passed"
    elif xfo is None:
        xfo_status = "missing"
    else:
        xfo_status = "invalid"
    checks.append(
        _header_check(
            "X-Frame-Options",
            "DENY or SAMEORIGIN (or CSP frame-ancestors)",
            xfo,
            xfo_status,
            "Low",
            "Add X-Frame-Options: DENY or a CSP frame-ancestors directive.",
        )
    )

    referrer = normalized.get("referrer-policy")
    safe_referrer_values = {
        "no-referrer",
        "same-origin",
        "strict-origin",
        "strict-origin-when-cross-origin",
    }
    referrer_valid = bool(
        referrer and referrer.strip().lower() in safe_referrer_values
    )
    checks.append(
        _header_check(
            "Referrer-Policy",
            "no-referrer, same-origin or strict-origin-when-cross-origin",
            referrer,
            "passed"
            if referrer_valid
            else ("missing" if referrer is None else "invalid"),
            "Low",
            "Add Referrer-Policy: no-referrer or strict-origin-when-cross-origin.",
        )
    )

    return checks


def _header_check(
    header: str,
    expected: str,
    actual: str | None,
    status: str,
    severity: str,
    remediation: str,
) -> JsonDict:
    return {
        "header": header,
        "expected": expected,
        "actual": actual,
        "status": status,
        "severity": severity if status in {"missing", "invalid"} else "Info",
        "remediation": remediation,
    }


def _csp_is_permissive(csp: str) -> bool:
    lowered = csp.lower()
    return "default-src *" in lowered or "script-src *" in lowered


def _check_cors(result: JsonDict) -> JsonDict:
    cors: JsonDict = {
        "status": "error",
        "detail": "",
        "access_control_allow_origin": None,
        "request": result["evidence"]["request"],
        "response": result["evidence"]["response"],
    }
    if result["error"]:
        cors["detail"] = f"CORS request failed: {result['error']}"
        return cors

    allow_origin = result["headers"].get("access-control-allow-origin")
    cors["access_control_allow_origin"] = allow_origin

    if allow_origin == "*":
        cors["status"] = "vulnerable"
        cors["detail"] = (
            "CORS allows all origins: Access-Control-Allow-Origin is *."
        )
    elif allow_origin == UNTRUSTED_ORIGIN:
        cors["status"] = "vulnerable"
        cors["detail"] = (
            "CORS reflects the untrusted origin "
            f"{UNTRUSTED_ORIGIN} in Access-Control-Allow-Origin."
        )
    elif allow_origin is None:
        cors["status"] = "passed"
        cors["detail"] = (
            "No Access-Control-Allow-Origin header was returned, so the "
            "untrusted origin is not allowed."
        )
    else:
        cors["status"] = "passed"
        cors["detail"] = (
            f"CORS allows only {allow_origin!r}, not the untrusted origin."
        )
    return cors


def _check_verbose_error(result: JsonDict) -> JsonDict:
    status_code = result["status_code"]
    if status_code is None or status_code < 400:
        return {
            "status": "not_tested",
            "explanation": (
                "The endpoint did not naturally return an error response, "
                "so verbose error leakage was not tested without "
                "deliberately triggering an exception."
            ),
            "matched_indicators": [],
        }

    body_lower = result["text"].lower()
    matched = [
        indicator for indicator in _VERBOSE_INDICATORS if indicator in body_lower
    ]
    if _INTERNAL_PATH_PATTERN.search(result["text"]):
        matched.append("internal_path")

    if matched:
        return {
            "status": "vulnerable",
            "explanation": "The natural error response exposes internal details.",
            "matched_indicators": matched,
        }
    return {
        "status": "passed",
        "explanation": "The natural error response contains no stack trace "
        "or internal path indicators.",
        "matched_indicators": [],
    }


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
        "severity": severity or ("Medium" if status == "vulnerable" else "Info"),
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
    extra_headers: Mapping[str, str],
    timeout: float,
) -> JsonDict:
    headers = {"Accept": "application/json, text/html", **extra_headers}
    request_evidence = _request_evidence(url, headers)
    try:
        response = session.get(url, headers=headers, timeout=timeout)
    except requests.RequestException as exc:
        return {
            "status_code": None,
            "headers": {},
            "text": "",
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
        "headers": {str(k).lower(): str(v) for k, v in response.headers.items()},
        "text": response.text,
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
    result = run_headers_test(
        base_url=os.getenv("BASE_URL", "http://127.0.0.1:8001"),
        endpoint="/profile",
    )
    print(json.dumps(result, indent=2))
