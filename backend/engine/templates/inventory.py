"""Deterministic API inventory test template for ASSURIX.

The test compares a small, bounded list of candidate paths against the
documented paths in an OpenAPI specification. A candidate is undocumented
only when it is absent from the specification paths. Accessible undocumented
endpoints are reported without claiming sensitive exposure unless the
response content confirms it. No AI or external scanning tool is used.

Standalone interface:
    run_inventory_test(
        base_url="http://127.0.0.1:8001",
        spec_path="specs/demo_openapi.json",
    )

The repository's ``specs/demo_openapi.json`` is currently an empty
placeholder. When the spec file is missing, empty or invalid, this module
falls back to the target's live ``/openapi.json`` document and records that
fallback in evidence. If neither source yields a valid specification, the
result is ``error``.

The standard documentation surfaces ``/docs``, ``/redoc`` and
``/openapi.json`` are reported as documentation endpoints rather than
undocumented API endpoints, because they serve the OpenAPI documentation
itself.

Local demo example:
    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    python -m backend.engine.templates.inventory

With FIXED=0 the example reports ``vulnerable`` because ``/debug/config``
is accessible and exposes configuration values. Restart the demo with
FIXED=1 and the same example reports ``passed``.
"""

from __future__ import annotations

import json
import os
import re
from collections.abc import Mapping
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import requests

TEST_ID = "INV-001"
DEFAULT_SPEC_PATH = "specs/demo_openapi.json"
DEFAULT_CANDIDATE_PATHS = [
    "/debug",
    "/debug/config",
    "/docs",
    "/redoc",
    "/openapi.json",
    "/admin",
    "/internal",
]
DOCUMENTATION_PATHS = {"/docs", "/redoc", "/openapi.json"}
MAX_CANDIDATES = 25
DEFAULT_TIMEOUT_SECONDS = 5.0
MAX_TIMEOUT_SECONDS = 30.0
MAX_BODY_CHARS = 2_000
REDACTED = "[REDACTED]"

_HTTP_METHODS = {"get", "put", "post", "delete", "options", "head", "patch", "trace"}

_CONFIG_KEYS = {
    "fixed_mode",
    "environment",
    "database",
    "debug",
    "allowed_origins",
    "user_count",
    "transaction_count",
}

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


def run_inventory_test(
    base_url: str,
    spec_path: str = DEFAULT_SPEC_PATH,
    candidate_paths: list[str] | None = None,
    timeout: float = 5.0,
    session: requests.Session | None = None,
) -> dict:
    """Run a deterministic undocumented-endpoint inventory test.

    Args:
        base_url: Authorized target base URL, for example
            ``http://127.0.0.1:8001``.
        spec_path: Path to the OpenAPI JSON file. When the file cannot be
            parsed, the target's live ``/openapi.json`` is used as a
            fallback and recorded in evidence.
        candidate_paths: Bounded candidate paths to check. Defaults to a
            small built-in list including ``/debug/config``.
        timeout: Per-request timeout in seconds, capped at 30 seconds.
        session: Optional ``requests.Session`` supplied by the runner.

    Returns:
        A structured result dictionary. Only harmless GET requests are
        made, without credentials or authorization tokens.
    """
    candidates = _normalize_candidates(candidate_paths)
    decisive_path = (
        "/debug/config" if "/debug/config" in candidates else (candidates[0] if candidates else "")
    )

    if timeout <= 0:
        return _result(
            decisive_path,
            "error",
            "Timeout must be positive.",
            _empty_evidence(spec_path),
            None,
        )
    if not candidates:
        return _result(
            decisive_path,
            "error",
            "At least one candidate path is required.",
            _empty_evidence(spec_path),
            None,
        )
    if len(candidates) > MAX_CANDIDATES:
        return _result(
            decisive_path,
            "error",
            f"candidate_paths is limited to {MAX_CANDIDATES} paths.",
            _empty_evidence(spec_path),
            None,
        )
    bounded_timeout = min(float(timeout), MAX_TIMEOUT_SECONDS)

    try:
        _validate_base_url(base_url)
    except ValueError as exc:
        return _result(
            decisive_path, "error", str(exc), _empty_evidence(spec_path), None
        )

    owns_session = session is None
    http = session or requests.Session()
    http.headers.update({"User-Agent": "ASSURIX-INV/1.0"})

    try:
        documented, spec_info, spec_error = _load_spec(
            http, base_url, spec_path, bounded_timeout
        )
        if documented is None:
            evidence = _empty_evidence(spec_path)
            evidence["spec"] = spec_info
            return _result(
                decisive_path,
                "error",
                f"OpenAPI specification could not be parsed: {spec_error}",
                evidence,
                None,
            )

        candidate_results: list[JsonDict] = []
        for path in candidates:
            candidate_results.append(
                _check_candidate(
                    http, base_url, path, documented, bounded_timeout
                )
            )

        accessible = [
            item
            for item in candidate_results
            if item["category"] == "accessible_undocumented"
        ]
        config_exposures = [
            item for item in accessible if item["config_exposure"]["confirmed"]
        ]
        inconclusive = [
            item
            for item in candidate_results
            if item["category"] == "inconclusive"
        ]

        remediation = [
            "Remove undocumented endpoints or document and authorize them "
            "in the OpenAPI specification.",
            "Disable debug and internal endpoints in release builds.",
            "Restrict API documentation endpoints in production when they "
            "are not intended to be public.",
        ]
        evidence: JsonDict = {
            "spec": spec_info,
            "documented_paths": documented,
            "candidate_results": candidate_results,
            "accessible_undocumented": [item["path"] for item in accessible],
            "config_exposures": [
                {
                    "path": item["path"],
                    "detected_keys": item["config_exposure"]["detected_keys"],
                }
                for item in config_exposures
            ],
            "remediation": remediation,
        }

        if accessible:
            decisive = config_exposures[0] if config_exposures else accessible[0]
            severity = "High" if config_exposures else "Medium"
            if config_exposures:
                message = (
                    f"Undocumented endpoint {decisive['path']} is accessible "
                    "and exposes configuration values: "
                    + ", ".join(decisive["config_exposure"]["detected_keys"])
                    + "."
                )
            else:
                message = (
                    f"Undocumented endpoint {decisive['path']} is accessible."
                )
            return _result(
                decisive["path"], "vulnerable", message, evidence, decisive, severity
            )

        if inconclusive:
            decisive = inconclusive[0]
            return _result(
                decisive["path"],
                "error",
                f"Candidate {decisive['path']} was inconclusive: "
                f"{decisive['detail']}",
                evidence,
                decisive,
            )

        return _result(
            decisive_path,
            "passed",
            "All checked undocumented endpoints are inaccessible.",
            evidence,
            _find_candidate(candidate_results, decisive_path),
        )
    finally:
        if owns_session:
            http.close()


def _empty_evidence(spec_path: str) -> JsonDict:
    return {
        "spec": {"source": None, "spec_path": spec_path, "file_error": None},
        "documented_paths": {},
        "candidate_results": [],
        "accessible_undocumented": [],
        "config_exposures": [],
        "remediation": [],
    }


def _normalize_candidates(candidate_paths: list[str] | None) -> list[str]:
    raw_paths = candidate_paths if candidate_paths is not None else DEFAULT_CANDIDATE_PATHS
    normalized: list[str] = []
    for raw in raw_paths:
        path = str(raw).strip()
        if not path:
            continue
        if not path.startswith("/"):
            path = f"/{path}"
        if path not in normalized:
            normalized.append(path)
    return normalized


def _validate_base_url(base_url: str) -> None:
    if not base_url or not str(base_url).strip():
        raise ValueError("base_url is required.")
    parts = urlsplit(str(base_url).strip())
    if parts.scheme not in {"http", "https"} or not parts.netloc:
        raise ValueError("base_url must be an absolute http or https URL.")


def _load_spec(
    session: requests.Session,
    base_url: str,
    spec_path: str,
    timeout: float,
) -> tuple[dict[str, list[str]] | None, JsonDict, str | None]:
    file_error: str | None = None
    try:
        text = Path(spec_path).read_text(encoding="utf-8")
        if not text.strip():
            raise ValueError("spec file is empty")
        documented = _parse_spec(json.loads(text))
        return documented, {
            "source": "file",
            "spec_path": spec_path,
            "file_error": None,
        }, None
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        file_error = f"{type(exc).__name__}: {exc}"

    live_url = f"{str(base_url).rstrip('/')}/openapi.json"
    try:
        response = session.get(
            live_url,
            headers={"Accept": "application/json", "Authorization": None},
            timeout=timeout,
        )
        if response.status_code != 200:
            raise ValueError(f"live spec returned HTTP {response.status_code}")
        documented = _parse_spec(response.json())
        return documented, {
            "source": "live_openapi_fallback",
            "spec_path": spec_path,
            "file_error": file_error,
        }, None
    except (requests.RequestException, ValueError) as exc:
        return None, {
            "source": None,
            "spec_path": spec_path,
            "file_error": file_error,
        }, f"{file_error}; live fallback failed: {exc}"


def _parse_spec(spec: Any) -> dict[str, list[str]]:
    if not isinstance(spec, dict) or not isinstance(spec.get("paths"), dict):
        raise ValueError("OpenAPI document does not contain a paths object")
    documented: dict[str, list[str]] = {}
    for path, operations in spec["paths"].items():
        methods: list[str] = []
        if isinstance(operations, dict):
            methods = sorted(
                method.upper()
                for method in operations
                if str(method).lower() in _HTTP_METHODS
            )
        documented[str(path)] = methods
    return documented


def _is_documented(path: str, documented: Mapping[str, list[str]]) -> bool:
    if path in documented:
        return True
    for documented_path in documented:
        pattern = re.sub(r"\{[^}]+\}", r"[^/]+", documented_path)
        if re.fullmatch(pattern, path):
            return True
    return False


def _check_candidate(
    session: requests.Session,
    base_url: str,
    path: str,
    documented: Mapping[str, list[str]],
    timeout: float,
) -> JsonDict:
    url = f"{str(base_url).rstrip('/')}{path}"
    result = _get(session, url, timeout)
    is_documented = _is_documented(path, documented)
    is_documentation_path = path in DOCUMENTATION_PATHS
    status_code = result["status_code"]

    config_exposure = _detect_config_exposure(result["body"])

    if is_documented:
        category = "documented"
        accessible = bool(status_code and 200 <= status_code < 300)
        detail = "Path is documented in the OpenAPI specification."
    elif is_documentation_path:
        category = "documentation_endpoint"
        accessible = bool(status_code and 200 <= status_code < 300)
        detail = (
            "Standard OpenAPI documentation surface; not counted as an "
            "undocumented API endpoint."
        )
    elif result["error"]:
        category = "inconclusive"
        accessible = False
        detail = f"Request failed: {result['error']}"
    elif status_code is not None and 200 <= status_code < 300:
        category = "accessible_undocumented"
        accessible = True
        detail = "Undocumented endpoint returned a successful response."
    elif status_code in {401, 403, 404}:
        category = "inaccessible_undocumented"
        accessible = False
        detail = f"Undocumented endpoint is inaccessible (HTTP {status_code})."
    else:
        category = "inconclusive"
        accessible = False
        detail = f"Unexpected HTTP status: {status_code}."

    return {
        "path": path,
        "documented": is_documented,
        "category": category,
        "accessible": accessible,
        "status_code": status_code,
        "detail": detail,
        "config_exposure": config_exposure,
        "request": result["evidence"]["request"],
        "response": result["evidence"]["response"],
    }


def _detect_config_exposure(body: Any) -> JsonDict:
    detected_keys: list[str] = []
    if isinstance(body, dict):
        detected_keys = sorted(_CONFIG_KEYS.intersection(body.keys()))
    confirmed = len(detected_keys) >= 3
    return {"confirmed": confirmed, "detected_keys": detected_keys}


def _find_candidate(
    candidate_results: list[JsonDict], path: str
) -> JsonDict | None:
    for item in candidate_results:
        if item["path"] == path:
            return item
    return candidate_results[0] if candidate_results else None


def _result(
    endpoint: str,
    status: str,
    message: str,
    evidence: JsonDict,
    decisive: JsonDict | None,
    severity: str | None = None,
) -> JsonDict:
    return {
        "test_id": TEST_ID,
        "endpoint": endpoint,
        "status": status,
        "severity": severity or ("Medium" if status == "vulnerable" else "Info"),
        "request": decisive.get("request", {}) if decisive else {},
        "response": decisive.get("response", {}) if decisive else {},
        "message": message,
        "evidence": evidence,
    }


def _get(
    session: requests.Session, url: str, timeout: float
) -> JsonDict:
    headers: dict[str, str | None] = {
        "Accept": "application/json, text/html",
        # Never send credentials, including any inherited from a session.
        "Authorization": None,
    }
    evidence_headers = {"Accept": "application/json, text/html"}
    request_evidence = _request_evidence(url, evidence_headers)
    try:
        response = session.get(
            url, headers=headers, timeout=timeout, allow_redirects=False
        )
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


def _parse_body(response: requests.Response) -> Any:
    try:
        return response.json()
    except ValueError:
        return response.text[:MAX_BODY_CHARS]


def _request_evidence(url: str, headers: Mapping[str, str]) -> JsonDict:
    return {
        "method": "GET",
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
        return value[:MAX_BODY_CHARS]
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
    result = run_inventory_test(
        base_url=os.getenv("BASE_URL", "http://127.0.0.1:8001"),
        spec_path=os.getenv("SPEC_PATH", DEFAULT_SPEC_PATH),
    )
    print(json.dumps(result, indent=2))
