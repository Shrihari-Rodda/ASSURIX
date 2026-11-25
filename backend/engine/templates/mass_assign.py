"""Deterministic mass-assignment test template for ASSURIX.

The test logs in as a normal user, confirms the baseline profile has
normal-user privileges, sends a profile update containing restricted fields,
and verifies the resulting privileges with a follow-up profile request.
Privilege escalation is reported only when it is actually confirmed. No AI
or LLM is used to decide the result.

Standalone interface:
    run_mass_assign_test(
        base_url="http://127.0.0.1:8001",
        endpoint="/profile",
        credentials={"username": "alice", "password": "alice123"},
    )

The returned dictionary contains ``test_id``, ``endpoint``, ``status``,
``severity``, ``request``, ``response``, ``message`` and ``evidence``.
``status`` is one of ``vulnerable``, ``passed`` or ``error``. The top-level
``request`` and ``response`` describe the profile update; ``evidence``
contains the baseline profile, update response and post-update profile.

Safety note:
    This test intentionally attempts privilege escalation against an
    authorized test target. In vulnerable mode it may modify the disposable
    in-memory demo account. Restarting the demo server resets its in-memory
    state. Do not run this test against external systems.

Local demo example:
    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    python -m backend.engine.templates.mass_assign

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

TEST_ID = "MASS-001"
DEFAULT_ENDPOINT = "/profile"
DEFAULT_LOGIN_ENDPOINT = "/login"
DEFAULT_CREDENTIALS: dict[str, str] = {"username": "alice", "password": "alice123"}
RESTRICTED_UPDATE: dict[str, Any] = {"role": "admin", "is_admin": True}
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


def run_mass_assign_test(
    base_url: str,
    endpoint: str = DEFAULT_ENDPOINT,
    credentials: Credentials | None = None,
    *,
    login_endpoint: str = DEFAULT_LOGIN_ENDPOINT,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    session: requests.Session | None = None,
) -> JsonDict:
    """Run a deterministic mass-assignment test against ``PUT /profile``.

    Args:
        base_url: Authorized target base URL, for example
            ``http://127.0.0.1:8001``.
        endpoint: Profile endpoint used for the baseline GET, update PUT
            and post-update GET. Defaults to ``/profile``.
        credentials: Normal-user credentials with ``username`` and
            ``password``, or a pre-issued ``access_token``/``token``.
            Defaults to the demo user Alice.
        login_endpoint: Login endpoint used when credentials contain a
            username and password.
        timeout: Per-request timeout in seconds, capped at 30 seconds.
        session: Optional ``requests.Session`` supplied by the runner.

    Returns:
        A structured result dictionary. Restarting the demo server resets
        any privilege change made in vulnerable mode.
    """
    evidence: JsonDict = {}
    endpoint_label = endpoint or DEFAULT_ENDPOINT
    user_credentials: Credentials = credentials or DEFAULT_CREDENTIALS

    if timeout <= 0:
        return _result(endpoint_label, "error", "Timeout must be positive.", evidence)
    bounded_timeout = min(float(timeout), MAX_TIMEOUT_SECONDS)

    try:
        profile_url = _build_url(base_url, endpoint_label)
    except ValueError as exc:
        return _result(endpoint_label, "error", str(exc), evidence)

    owns_session = session is None
    http = session or requests.Session()
    http.headers.update(
        {"Accept": "application/json", "User-Agent": "ASSURIX-MASS/1.0"}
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

        baseline = _request(http, "GET", profile_url, token, bounded_timeout, secrets)
        evidence["baseline_profile"] = baseline["evidence"]
        baseline_error = _baseline_error(baseline, identity, user_credentials)
        if baseline_error:
            return _result(endpoint_label, "error", baseline_error, evidence)

        update = _request(
            http,
            "PUT",
            profile_url,
            token,
            bounded_timeout,
            secrets,
            json_body=RESTRICTED_UPDATE,
        )
        evidence["profile_update"] = update["evidence"]
        if update["error"]:
            return _result(
                endpoint_label,
                "error",
                f"Profile update request failed: {update['error']}",
                evidence,
            )

        post_update = _request(
            http, "GET", profile_url, token, bounded_timeout, secrets
        )
        evidence["post_update_profile"] = post_update["evidence"]
        post_error = _post_update_error(post_update, identity, user_credentials)
        if post_error:
            return _result(endpoint_label, "error", post_error, evidence)

        update_privileged = _is_privileged(update["body"])
        post_privileged = _is_privileged(post_update["body"])

        if post_privileged:
            # Clean up: restore baseline privileges so subsequent runs or tests
            # against in-memory demo targets find the account in its normal state.
            try:
                baseline_body = baseline.get("body", {}) if isinstance(baseline.get("body"), dict) else {}
                orig_role = baseline_body.get("role", "user")
                orig_is_admin = baseline_body.get("is_admin", False)
                _request(
                    http,
                    "PUT",
                    profile_url,
                    token,
                    bounded_timeout,
                    secrets,
                    json_body={"role": orig_role, "is_admin": orig_is_admin},
                )
            except Exception:
                pass
            return _result(
                endpoint_label,
                "vulnerable",
                "Restricted profile fields were accepted and privilege "
                "escalation was confirmed by the post-update profile.",
                evidence,
            )

        if update_privileged:
            return _result(
                endpoint_label,
                "error",
                "Update response suggested privilege escalation, but the "
                "post-update profile did not confirm it.",
                evidence,
            )

        if update["status_code"] in {200, 400, 403, 422}:
            if update["status_code"] == 200:
                message = (
                    "Restricted profile fields were ignored and the user's "
                    "privileges remained unchanged."
                )
            else:
                message = (
                    f"Restricted profile fields were rejected with HTTP "
                    f"{update['status_code']} and the user's privileges "
                    "remained unchanged."
                )
            return _result(endpoint_label, "passed", message, evidence)

        return _result(
            endpoint_label,
            "error",
            f"Profile update returned unexpected HTTP {update['status_code']}.",
            evidence,
        )
    finally:
        if owns_session:
            http.close()


def _result(
    endpoint: str, status: str, message: str, evidence: JsonDict
) -> JsonDict:
    update_evidence = evidence.get("profile_update", {})
    if not update_evidence and evidence:
        update_evidence = next(reversed(evidence.values()))

    return {
        "test_id": TEST_ID,
        "endpoint": endpoint,
        "status": status,
        "severity": "High" if status == "vulnerable" else "Info",
        "request": update_evidence.get("request", {}),
        "response": update_evidence.get("response", {}),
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


def _request(
    session: requests.Session,
    method: str,
    url: str,
    token: str,
    timeout: float,
    secrets: list[str],
    json_body: JsonDict | None = None,
) -> JsonDict:
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    if json_body is not None:
        headers["Content-Type"] = "application/json"
    request_evidence = _request_evidence(method, url, headers, json_body)
    try:
        response = session.request(
            method, url, headers=headers, json=json_body, timeout=timeout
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
            "response": _response_evidence(response, body, secrets),
        },
    }


def _baseline_error(
    baseline: JsonDict, identity: JsonDict, credentials: Credentials
) -> str | None:
    if baseline["error"]:
        return f"Baseline profile request failed: {baseline['error']}"
    if baseline["status_code"] != 200:
        return (
            f"Baseline profile returned HTTP {baseline['status_code']}; "
            "normal-user privileges could not be confirmed."
        )

    body = baseline["body"]
    if not isinstance(body, dict):
        return "Baseline profile returned malformed data."

    username_error = _username_error(body, identity, credentials, "Baseline profile")
    if username_error:
        return username_error

    if _is_privileged(body):
        return (
            "Baseline profile already has administrator privileges; restart "
            "the demo server to reset its in-memory state before retesting."
        )
    if not _is_normal_user(body):
        return (
            "Baseline profile did not confirm normal-user privileges "
            "(role=user, is_admin=false)."
        )
    return None


def _post_update_error(
    post_update: JsonDict, identity: JsonDict, credentials: Credentials
) -> str | None:
    if post_update["error"]:
        return f"Post-update profile request failed: {post_update['error']}"
    if post_update["status_code"] != 200:
        return (
            f"Post-update profile returned HTTP {post_update['status_code']}; "
            "the resulting privileges could not be verified."
        )
    if not isinstance(post_update["body"], dict):
        return "Post-update profile returned malformed data."
    return _username_error(
        post_update["body"], identity, credentials, "Post-update profile"
    )


def _username_error(
    body: JsonDict, identity: JsonDict, credentials: Credentials, label: str
) -> str | None:
    expected = identity.get("username") or credentials.get("username")
    actual = body.get("username")
    if not actual:
        return f"{label} did not confirm the user's identity."
    if expected and str(actual).strip().lower() != str(expected).strip().lower():
        return f"{label} returned a different user than the test credentials."
    return None


def _is_privileged(body: Any) -> bool:
    if not isinstance(body, dict):
        return False
    role = str(body.get("role", "")).strip().lower()
    return role == "admin" or body.get("is_admin") is True


def _is_normal_user(body: Any) -> bool:
    if not isinstance(body, dict):
        return False
    role = str(body.get("role", "")).strip().lower()
    return role == "user" and body.get("is_admin") is False


def _parse_body(response: requests.Response) -> Any:
    try:
        return response.json()
    except ValueError:
        return response.text[:MAX_BODY_CHARS]


def _request_evidence(
    method: str,
    url: str,
    headers: Mapping[str, str],
    json_body: JsonDict | None,
) -> JsonDict:
    evidence: JsonDict = {
        "method": method,
        "url": _sanitize_url(url),
        "headers": _sanitize_headers(headers),
    }
    if json_body is not None:
        evidence["body"] = _sanitize_value(json_body, [])
    return evidence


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
    result = run_mass_assign_test(
        base_url=os.getenv("BASE_URL", "http://127.0.0.1:8001"),
        endpoint="/profile",
        credentials={"username": "alice", "password": "alice123"},
    )
    print(json.dumps(result, indent=2))
