"""Deterministic BFLA test template for ASSURIX.

BFLA (Broken Function Level Authorization) is confirmed only when a verified
normal user can call an admin-only endpoint and receives protected admin data.
No AI or LLM is used to decide the result.

Standalone interface:
    run_bfla_test(
        base_url="http://127.0.0.1:8001",
        endpoint="/admin/users",
        credentials={"username": "alice", "password": "alice123"},
    )

The returned dictionary contains ``test_id``, ``endpoint``, ``status``,
``severity``, ``request``, ``response``, ``message`` and ``evidence``.
``status`` is one of ``vulnerable``, ``passed`` or ``error``. The top-level
``request`` and ``response`` describe the admin-endpoint request; ``evidence``
also contains the profile verification request.

Local demo example:
    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    python -m backend.engine.templates.bfla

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

TEST_ID = "BFLA-001"
DEFAULT_ENDPOINT = "/admin/users"
DEFAULT_PROFILE_ENDPOINT = "/profile"
DEFAULT_LOGIN_ENDPOINT = "/login"
DEFAULT_CREDENTIALS: dict[str, str] = {"username": "alice", "password": "alice123"}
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

Credentials = Mapping[str, Any]
JsonDict = dict[str, Any]


def run_bfla_test(
    base_url: str,
    endpoint: str = DEFAULT_ENDPOINT,
    credentials: Credentials | None = None,
    *,
    profile_endpoint: str = DEFAULT_PROFILE_ENDPOINT,
    login_endpoint: str = DEFAULT_LOGIN_ENDPOINT,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    session: requests.Session | None = None,
) -> JsonDict:
    """Run a deterministic BFLA test against an admin-only endpoint.

    Args:
        base_url: Authorized target base URL, for example
            ``http://127.0.0.1:8001``.
        endpoint: Admin-only endpoint to request with the normal user's
            token. Defaults to ``/admin/users``.
        credentials: Normal-user credentials with ``username`` and
            ``password``, or a pre-issued ``access_token``/``token``.
            Defaults to the demo user Alice.
        profile_endpoint: Endpoint used to confirm the user's identity and
            non-admin role before the admin request.
        login_endpoint: Login endpoint used when credentials contain a
            username and password.
        timeout: Per-request timeout in seconds, capped at 30 seconds.
        session: Optional ``requests.Session`` supplied by the runner.

    Returns:
        A structured result dictionary. After login this function performs
        only GET requests and never modifies user data.
    """
    evidence: JsonDict = {}
    endpoint_label = endpoint or DEFAULT_ENDPOINT
    user_credentials: Credentials = credentials or DEFAULT_CREDENTIALS

    if timeout <= 0:
        return _result(endpoint_label, "error", "Timeout must be positive.", evidence)
    bounded_timeout = min(float(timeout), MAX_TIMEOUT_SECONDS)

    try:
        profile_url = _build_url(base_url, profile_endpoint)
        admin_url = _build_url(base_url, endpoint_label)
    except ValueError as exc:
        return _result(endpoint_label, "error", str(exc), evidence)

    owns_session = session is None
    http = session or requests.Session()
    http.headers.update(
        {"Accept": "application/json", "User-Agent": "ASSURIX-BFLA/1.0"}
    )

    try:
        token, identity, login_error = _login(
            http, base_url, login_endpoint, user_credentials, bounded_timeout
        )
        if token is None:
            return _result(
                endpoint_label,
                "error",
                f"Normal-user authentication failed: {login_error}",
                evidence,
            )

        secrets = [token]

        profile = _get(http, profile_url, token, bounded_timeout, secrets)
        evidence["profile_verification"] = profile["evidence"]
        profile_error = _profile_error(profile, identity, user_credentials)
        if profile_error:
            return _result(endpoint_label, "error", profile_error, evidence)

        admin = _get(http, admin_url, token, bounded_timeout, secrets)
        evidence["admin_endpoint_request"] = admin["evidence"]

        if admin["error"]:
            return _result(
                endpoint_label,
                "error",
                f"Admin endpoint request failed: {admin['error']}",
                evidence,
            )

        status_code = admin["status_code"]
        if status_code == 200:
            if not _contains_admin_data(admin["body"]):
                return _result(
                    endpoint_label,
                    "error",
                    "Admin endpoint returned HTTP 200 but did not return "
                    "protected admin data.",
                    evidence,
                )
            return _result(
                endpoint_label,
                "vulnerable",
                "Normal user successfully accessed the admin-only endpoint "
                "and received protected admin data.",
                evidence,
            )

        if status_code in {401, 403}:
            return _result(
                endpoint_label,
                "passed",
                f"Access to the admin endpoint was denied with HTTP {status_code}.",
                evidence,
            )

        return _result(
            endpoint_label,
            "error",
            f"Unexpected HTTP status from admin endpoint: {status_code}.",
            evidence,
        )
    finally:
        if owns_session:
            http.close()


def _result(
    endpoint: str, status: str, message: str, evidence: JsonDict
) -> JsonDict:
    admin_evidence = evidence.get("admin_endpoint_request", {})
    if not admin_evidence and evidence:
        admin_evidence = next(reversed(evidence.values()))

    return {
        "test_id": TEST_ID,
        "endpoint": endpoint,
        "status": status,
        "severity": "High" if status == "vulnerable" else "Info",
        "request": admin_evidence.get("request", {}),
        "response": admin_evidence.get("response", {}),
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


def _login(
    session: requests.Session,
    base_url: str,
    login_endpoint: str,
    credentials: Credentials,
    timeout: float,
) -> tuple[str | None, JsonDict, str | None]:
    supplied_token = credentials.get("access_token") or credentials.get("token")
    if supplied_token:
        return str(supplied_token), dict(credentials), None

    username = credentials.get("username")
    password = credentials.get("password")
    if not username or not password:
        return None, {}, "username and password are required"

    login_url = f"{str(base_url).rstrip('/')}/{login_endpoint.lstrip('/')}"
    try:
        response = session.post(
            login_url,
            json={"username": username, "password": password},
            timeout=timeout,
        )
    except requests.RequestException as exc:
        return None, {}, f"{type(exc).__name__}: {exc}"

    if response.status_code != 200:
        return None, {}, f"login returned HTTP {response.status_code}"

    body = _parse_body(response)
    if not isinstance(body, dict):
        return None, {}, "login returned a malformed response"

    token = body.get("access_token") or body.get("token")
    if not token:
        return None, {}, "login response did not contain an access token"

    identity = body.get("user") if isinstance(body.get("user"), dict) else {}
    return str(token), identity, None


def _get(
    session: requests.Session,
    url: str,
    token: str,
    timeout: float,
    secrets: list[str],
) -> JsonDict:
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    request_evidence = _request_evidence("GET", url, headers)
    try:
        response = session.get(url, headers=headers, timeout=timeout)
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
            "response": _response_evidence(response, body, secrets),
        },
    }


def _profile_error(
    profile: JsonDict, identity: JsonDict, credentials: Credentials
) -> str | None:
    if profile["error"]:
        return f"Profile verification request failed: {profile['error']}"
    if profile["status_code"] != 200:
        return (
            f"Profile verification returned HTTP {profile['status_code']}; "
            "the normal user's identity could not be confirmed."
        )

    body = profile["body"]
    if not isinstance(body, dict):
        return "Profile verification returned malformed data."

    expected_username = identity.get("username") or credentials.get("username")
    profile_username = body.get("username")
    if expected_username and profile_username:
        if str(profile_username).strip().lower() != str(expected_username).strip().lower():
            return "Profile verification returned a different user than the test credentials."
    elif not profile_username:
        return "Profile verification did not confirm the user's identity."

    if "role" not in body and "is_admin" not in body:
        return "Profile verification did not confirm the user's role."

    role = str(body.get("role", "")).strip().lower()
    if role == "admin" or body.get("is_admin") is True:
        return (
            "The test user is an administrator; BFLA cannot be confirmed "
            "with an admin account."
        )
    return None


def _contains_admin_data(body: Any) -> bool:
    """Return True only when the body contains protected user/admin records."""
    if isinstance(body, list):
        return any(_is_user_record(item) for item in body)
    if isinstance(body, dict):
        for key in ("users", "data", "items", "results"):
            value = body.get(key)
            if isinstance(value, list) and any(_is_user_record(item) for item in value):
                return True
        return _is_user_record(body)
    return False


def _is_user_record(value: Any) -> bool:
    if not isinstance(value, dict):
        return False
    has_identity = bool(value.get("username") or value.get("email"))
    has_account_field = any(
        key in value for key in ("id", "role", "is_admin", "balance_cents")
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


def _response_evidence(
    response: requests.Response, body: Any, secrets: list[str]
) -> JsonDict:
    return {
        "status_code": response.status_code,
        "headers": _sanitize_headers(response.headers),
        "body": _sanitize_value(body, secrets),
    }


def _sanitize_headers(headers: Mapping[str, Any]) -> JsonDict:
    sanitized: JsonDict = {}
    for key, value in headers.items():
        key_text = str(key)
        sanitized[key_text] = (
            REDACTED if _is_sensitive_key(key_text) else str(value)
        )
    return sanitized


def _sanitize_value(value: Any, secrets: list[str]) -> Any:
    if isinstance(value, dict):
        return {
            str(key): (
                REDACTED
                if _is_sensitive_key(str(key))
                else _sanitize_value(item, secrets)
            )
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_sanitize_value(item, secrets) for item in value]
    if isinstance(value, str):
        sanitized = value
        for secret in secrets:
            if secret:
                sanitized = sanitized.replace(secret, REDACTED)
        return sanitized[:MAX_BODY_CHARS]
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
    result = run_bfla_test(
        base_url=os.getenv("BASE_URL", "http://127.0.0.1:8001"),
        endpoint="/admin/users",
        credentials={"username": "alice", "password": "alice123"},
    )
    print(json.dumps(result, indent=2))
