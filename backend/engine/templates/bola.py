"""Deterministic BOLA test template for ASSURIX.

BOLA (Broken Object Level Authorization) is confirmed only when User A can
retrieve User B's private transaction after both users' own transactions have
been verified as baselines. No AI or LLM is used to decide the result.

Standalone interface:
    run_bola_test(
        base_url="http://127.0.0.1:8001",
        endpoint="/transactions/{id}",
        user_a_credentials={"username": "alice", "password": "alice123"},
        user_b_credentials={"username": "bob", "password": "bob123"},
        user_a_transaction_id=1,
        user_b_transaction_id=2,
    )

The returned dictionary contains ``test_id``, ``endpoint``, ``status``,
``severity``, ``request``, ``response``, ``message`` and ``evidence``.
``status`` is one of ``vulnerable``, ``passed`` or ``error``. The top-level
``request`` and ``response`` describe the cross-user request; ``evidence``
also contains the two baseline requests.

Local demo example:
    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    python -m backend.engine.templates.bola

With FIXED=0 the example reports ``vulnerable``. Restart the demo with
FIXED=1 and the same example reports ``passed``.
"""

from __future__ import annotations

import json
import os
from collections.abc import Mapping
from typing import Any
from urllib.parse import parse_qsl, quote, urlencode, urlsplit, urlunsplit

import requests

TEST_ID = "BOLA-001"
DEFAULT_ENDPOINT = "/transactions/{id}"
DEFAULT_LOGIN_ENDPOINT = "/login"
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


def run_bola_test(
    base_url: str,
    endpoint: str = DEFAULT_ENDPOINT,
    user_a_credentials: Credentials | None = None,
    user_b_credentials: Credentials | None = None,
    user_a_transaction_id: int | str | None = None,
    user_b_transaction_id: int | str | None = None,
    *,
    login_endpoint: str = DEFAULT_LOGIN_ENDPOINT,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    session: requests.Session | None = None,
) -> JsonDict:
    """Run a deterministic BOLA test against a transaction endpoint.

    Args:
        base_url: Authorized target base URL, for example
            ``http://127.0.0.1:8001``.
        endpoint: Transaction endpoint template. ``{id}`` and
            ``{transaction_id}`` placeholders are supported.
        user_a_credentials: Mapping with ``username`` and ``password``, or a
            pre-issued ``access_token``/``token``. It may also contain
            ``transaction_id``.
        user_b_credentials: Same format as ``user_a_credentials`` for a
            different normal user.
        user_a_transaction_id: Transaction owned by User A. Falls back to
            ``transaction_id`` in User A's credentials.
        user_b_transaction_id: Transaction owned by User B. Falls back to
            ``transaction_id`` in User B's credentials.
        login_endpoint: Login endpoint used when credentials contain a
            username and password.
        timeout: Per-request timeout in seconds, capped at 30 seconds.
        session: Optional ``requests.Session`` supplied by the runner.

    Returns:
        A structured result dictionary. This function only reads
        transactions; it never creates, modifies, refunds or deletes them.
    """
    evidence: JsonDict = {}
    endpoint_label = endpoint or DEFAULT_ENDPOINT

    if user_a_credentials is None or user_b_credentials is None:
        return _result(
            endpoint_label,
            "error",
            "Credentials for two normal test users are required.",
            evidence,
        )

    a_transaction_id = _transaction_id(user_a_credentials, user_a_transaction_id)
    b_transaction_id = _transaction_id(user_b_credentials, user_b_transaction_id)
    if a_transaction_id is None or b_transaction_id is None:
        return _result(
            endpoint_label,
            "error",
            "A transaction ID for each test user is required.",
            evidence,
        )
    if str(a_transaction_id) == str(b_transaction_id):
        return _result(
            endpoint_label,
            "error",
            "User A and User B must use different transaction IDs.",
            evidence,
        )
    if _same_user(user_a_credentials, user_b_credentials):
        return _result(
            endpoint_label,
            "error",
            "User A and User B must be different users.",
            evidence,
        )
    if timeout <= 0:
        return _result(endpoint_label, "error", "Timeout must be positive.", evidence)
    bounded_timeout = min(float(timeout), MAX_TIMEOUT_SECONDS)

    try:
        a_own_url = _build_url(base_url, endpoint_label, a_transaction_id)
        b_own_url = _build_url(base_url, endpoint_label, b_transaction_id)
    except ValueError as exc:
        return _result(endpoint_label, "error", str(exc), evidence)

    owns_session = session is None
    http = session or requests.Session()
    http.headers.update(
        {"Accept": "application/json", "User-Agent": "ASSURIX-BOLA/1.0"}
    )

    try:
        a_token, a_identity, a_error = _login(
            http, base_url, login_endpoint, user_a_credentials, bounded_timeout
        )
        if a_token is None:
            return _result(
                endpoint_label,
                "error",
                f"User A authentication failed: {a_error}",
                evidence,
            )

        b_token, b_identity, b_error = _login(
            http, base_url, login_endpoint, user_b_credentials, bounded_timeout
        )
        if b_token is None:
            return _result(
                endpoint_label,
                "error",
                f"User B authentication failed: {b_error}",
                evidence,
            )

        secrets = [a_token, b_token]

        a_baseline = _get_transaction(http, a_own_url, a_token, bounded_timeout, secrets)
        evidence["user_a_own_transaction"] = a_baseline["evidence"]
        baseline_error = _baseline_error(
            a_baseline, a_transaction_id, a_identity, user_a_credentials, "User A"
        )
        if baseline_error:
            return _result(endpoint_label, "error", baseline_error, evidence)

        b_baseline = _get_transaction(http, b_own_url, b_token, bounded_timeout, secrets)
        evidence["user_b_own_transaction"] = b_baseline["evidence"]
        baseline_error = _baseline_error(
            b_baseline, b_transaction_id, b_identity, user_b_credentials, "User B"
        )
        if baseline_error:
            return _result(endpoint_label, "error", baseline_error, evidence)

        cross = _get_transaction(http, b_own_url, a_token, bounded_timeout, secrets)
        evidence["user_a_cross_user_transaction"] = cross["evidence"]

        if cross["error"]:
            return _result(
                endpoint_label,
                "error",
                f"Cross-user request failed: {cross['error']}",
                evidence,
            )

        status_code = cross["status_code"]
        if status_code == 200:
            body = cross["body"]
            if not _body_id_matches(body, b_transaction_id):
                return _result(
                    endpoint_label,
                    "error",
                    "Cross-user request returned 200 but did not return User B's transaction.",
                    evidence,
                )
            owner_matches = _body_owner_matches(body, b_identity, user_b_credentials)
            if owner_matches is False:
                return _result(
                    endpoint_label,
                    "error",
                    "Cross-user request returned a transaction owned by another user.",
                    evidence,
                )
            return _result(
                endpoint_label,
                "vulnerable",
                "User A successfully retrieved User B's private transaction.",
                evidence,
            )

        if status_code in {401, 403}:
            return _result(
                endpoint_label,
                "passed",
                f"Access to User B's transaction was denied with HTTP {status_code}.",
                evidence,
            )

        if status_code == 404:
            return _result(
                endpoint_label,
                "passed",
                "User B's transaction was hidden from User A with HTTP 404 "
                "after User B's baseline request succeeded.",
                evidence,
            )

        return _result(
            endpoint_label,
            "error",
            f"Unexpected HTTP status from cross-user request: {status_code}.",
            evidence,
        )
    finally:
        if owns_session:
            http.close()


def _result(
    endpoint: str, status: str, message: str, evidence: JsonDict
) -> JsonDict:
    cross_evidence = evidence.get("user_a_cross_user_transaction", {})
    if not cross_evidence and evidence:
        cross_evidence = next(reversed(evidence.values()))

    return {
        "test_id": TEST_ID,
        "endpoint": endpoint,
        "status": status,
        "severity": "High" if status == "vulnerable" else "Info",
        "request": cross_evidence.get("request", {}),
        "response": cross_evidence.get("response", {}),
        "message": message,
        "evidence": evidence,
    }


def _transaction_id(
    credentials: Credentials, explicit_id: int | str | None
) -> int | str | None:
    if explicit_id is not None:
        return explicit_id
    for key in ("transaction_id", "own_transaction_id"):
        value = credentials.get(key)
        if value is not None:
            return value  # type: ignore[return-value]
    return None


def _same_user(user_a: Credentials, user_b: Credentials) -> bool:
    a_username = str(user_a.get("username", "")).strip().lower()
    b_username = str(user_b.get("username", "")).strip().lower()
    if a_username and b_username:
        return a_username == b_username
    a_id = user_a.get("user_id", user_a.get("id"))
    b_id = user_b.get("user_id", user_b.get("id"))
    return a_id is not None and b_id is not None and str(a_id) == str(b_id)


def _build_url(base_url: str, endpoint: str, transaction_id: int | str) -> str:
    if not base_url or not str(base_url).strip():
        raise ValueError("base_url is required.")
    base_parts = urlsplit(str(base_url).strip())
    if base_parts.scheme not in {"http", "https"} or not base_parts.netloc:
        raise ValueError("base_url must be an absolute http or https URL.")

    path = (endpoint or DEFAULT_ENDPOINT).strip()
    encoded_id = quote(str(transaction_id), safe="")
    if "{id}" in path:
        path = path.replace("{id}", encoded_id)
    elif "{transaction_id}" in path:
        path = path.replace("{transaction_id}", encoded_id)
    elif "{" not in path:
        path = f"{path.rstrip('/')}/{encoded_id}"
    else:
        raise ValueError("endpoint must contain {id} or {transaction_id}.")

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


def _get_transaction(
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


def _baseline_error(
    baseline: JsonDict,
    transaction_id: int | str,
    identity: JsonDict,
    credentials: Credentials,
    label: str,
) -> str | None:
    if baseline["error"]:
        return f"{label} baseline request failed: {baseline['error']}"
    if baseline["status_code"] != 200:
        return (
            f"{label} baseline request returned HTTP {baseline['status_code']}; "
            "the BOLA test cannot be confirmed."
        )
    if not _body_id_matches(baseline["body"], transaction_id):
        return f"{label} baseline response did not return the expected transaction."
    if _body_owner_matches(baseline["body"], identity, credentials) is False:
        return f"{label} baseline transaction does not belong to {label}."
    return None


def _body_id_matches(body: Any, transaction_id: int | str) -> bool:
    if not isinstance(body, dict):
        return False
    body_id = body.get("id", body.get("transaction_id"))
    return body_id is not None and str(body_id) == str(transaction_id)


def _body_owner_matches(
    body: Any, identity: JsonDict, credentials: Credentials
) -> bool | None:
    """Return True/False when ownership can be compared, otherwise None."""
    if not isinstance(body, dict):
        return None

    expected_ids = {
        str(value)
        for value in (
            identity.get("id"),
            identity.get("user_id"),
            credentials.get("id"),
            credentials.get("user_id"),
        )
        if value is not None
    }
    expected_usernames = {
        str(value).strip().lower()
        for value in (identity.get("username"), credentials.get("username"))
        if value
    }

    owner_id = body.get("owner_id", body.get("user_id"))
    if owner_id is not None and expected_ids:
        return str(owner_id) in expected_ids

    owner_username = body.get("owner_username", body.get("username"))
    if owner_username and expected_usernames:
        return str(owner_username).strip().lower() in expected_usernames

    return None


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
    result = run_bola_test(
        base_url=os.getenv("BASE_URL", "http://127.0.0.1:8001"),
        endpoint="/transactions/{id}",
        user_a_credentials={"username": "alice", "password": "alice123"},
        user_b_credentials={"username": "bob", "password": "bob123"},
        user_a_transaction_id=1,
        user_b_transaction_id=2,
    )
    print(json.dumps(result, indent=2))
