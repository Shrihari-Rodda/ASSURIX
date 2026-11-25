"""Central deterministic test runner for ASSURIX.

The runner executes an approved plan sequentially through the existing
template functions. It does not reimplement vulnerability detection, does not
dynamically import user-supplied modules, and does not depend on Person 2's
database, FastAPI routes, AI planner or persistence logic.

Integration contract:
    run_plan(plan, base_url, creds) -> list[dict]

Each result contains ``test_id``, ``endpoint``, ``status``, ``severity``,
``request``, ``response``, ``message`` and ``evidence``. Template evidence
is preserved and sanitized again by the runner as defense in depth.

Safety:
    Only loopback targets are allowed by default. Additional authorized
    hosts may be configured with the comma-separated environment variable
    ``ASSURIX_TARGET_ALLOWLIST``. URLs with embedded credentials and
    non-http(s) schemes are rejected. The shared session does not follow
    redirects, so a redirect cannot move testing to another host.

Sample:
    FIXED=0 uvicorn demo_app.main:app --host 127.0.0.1 --port 8001
    python -m backend.engine.runner

Restart the demo server between vulnerable and fixed sample runs so
in-memory state, including mass-assignment and rate-limit effects, resets.
"""

from __future__ import annotations

import ipaddress
import json
import os
import re
from collections.abc import Mapping
from typing import Any
from urllib.parse import urlsplit

import requests

try:
    from .templates.auth import run_auth_test
    from .templates.bfla import run_bfla_test
    from .templates.bola import run_bola_test
    from .templates.headers import run_headers_test
    from .templates.injection import run_injection_test
    from .templates.inventory import run_inventory_test
    from .templates.mass_assign import run_mass_assign_test
    from .templates.rate_limit import run_rate_limit_test
except ImportError:  # Running with the repository root on sys.path.
    from backend.engine.templates.auth import run_auth_test
    from backend.engine.templates.bfla import run_bfla_test
    from backend.engine.templates.bola import run_bola_test
    from backend.engine.templates.headers import run_headers_test
    from backend.engine.templates.injection import run_injection_test
    from backend.engine.templates.inventory import run_inventory_test
    from backend.engine.templates.mass_assign import run_mass_assign_test
    from backend.engine.templates.rate_limit import run_rate_limit_test

DEFAULT_TIMEOUT_SECONDS = 5.0
MAX_TIMEOUT_SECONDS = 30.0
MAX_PLAN_TESTS = 50
REDACTED = "[REDACTED]"

_VALID_STATUSES = {"passed", "vulnerable", "error"}
_VALID_SEVERITIES = {"Info", "Low", "Medium", "High", "Critical"}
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

_TEMPLATE_ALIASES = {
    "bola": "bola",
    "bola_swap_id": "bola",
    "bola-001": "bola",
    "bfla": "bfla",
    "bfla_role_swap": "bfla",
    "bfla-001": "bfla",
    "auth": "auth",
    "auth_missing_token": "auth",
    "auth-001": "auth",
    "rate_limit": "rate_limit",
    "rate_limit_burst": "rate_limit",
    "rate-001": "rate_limit",
    "mass_assign": "mass_assign",
    "mass_assignment": "mass_assign",
    "mass-001": "mass_assign",
    "injection": "injection",
    "injection_probe": "injection",
    "inj-001": "injection",
    "headers": "headers",
    "security_headers": "headers",
    "headers-001": "headers",
    "inventory": "inventory",
    "undocumented_endpoint": "inventory",
    "inv-001": "inventory",
}

_TEMPLATE_DEFAULTS = {
    "bola": {"test_id": "BOLA-001", "endpoint": "/transactions/{id}"},
    "bfla": {"test_id": "BFLA-001", "endpoint": "/admin/users"},
    "auth": {"test_id": "AUTH-001", "endpoint": "/profile"},
    "rate_limit": {"test_id": "RATE-001", "endpoint": "/login"},
    "mass_assign": {"test_id": "MASS-001", "endpoint": "/profile"},
    "injection": {"test_id": "INJ-001", "endpoint": "/search"},
    "headers": {"test_id": "HEADERS-001", "endpoint": "/profile"},
    "inventory": {"test_id": "INV-001", "endpoint": "/debug/config"},
}

JsonDict = dict[str, Any]


def run_plan(plan: list, base_url: str, creds: dict, on_result=None) -> list[dict]:
    """Execute an approved security test plan sequentially.

    Args:
        plan: List of test names, dictionaries, or Pydantic-like objects.
        base_url: Authorized loopback or explicitly allowlisted target.
        creds: Credentials mapping. Supported keys include ``user_a``,
            ``user_b``, ``user``, ``admin`` and ``login_endpoint``.

    Returns:
        One normalized result dictionary per plan entry, in plan order.
    """
    secrets = _collect_secrets(creds)

    if plan is None or not isinstance(plan, (list, tuple)):
        return [
            _error_result(
                "UNKNOWN",
                "",
                "Invalid plan: expected a list of planned tests.",
                secrets,
            )
        ]
    if len(plan) == 0:
        return []
    if len(plan) > MAX_PLAN_TESTS:
        return [
            _error_result(
                "UNKNOWN",
                "",
                f"Invalid plan: at most {MAX_PLAN_TESTS} tests are allowed.",
                secrets,
            )
        ]

    normalized_entries = [_normalize_entry(entry) for entry in plan]

    url_error = _validate_base_url(base_url)
    if url_error:
        return [
            _error_result(
                entry["test_id"] or "UNKNOWN",
                entry["endpoint"],
                url_error,
                secrets,
            )
            for entry in normalized_entries
        ]

    if creds is not None and not isinstance(creds, Mapping):
        return [
            _error_result(
                entry["test_id"] or "UNKNOWN",
                entry["endpoint"],
                "Invalid credentials: expected a dictionary.",
                secrets,
            )
            for entry in normalized_entries
        ]
    credentials: Mapping[str, Any] = creds or {}

    # Execute in a contamination-safe order (rate-limit lockouts and
    # mass-assignment state changes run last) while returning results in
    # the original plan order. Detection logic stays in the templates.
    execution_priority = {
        "bola": 0,
        "bfla": 1,
        "auth": 2,
        "injection": 3,
        "headers": 4,
        "inventory": 5,
        "mass_assign": 6,
        "rate_limit": 7,
    }
    execution_order = sorted(
        range(len(normalized_entries)),
        key=lambda i: (
            execution_priority.get(normalized_entries[i]["template"], 99),
            i,
        ),
    )
    results: list[dict] = [{} for _ in normalized_entries]
    session = requests.Session()
    session.max_redirects = 0
    try:
        for done, index in enumerate(execution_order, start=1):
            results[index] = _execute_entry(
                normalized_entries[index], base_url, credentials, session, secrets
            )
            if on_result is not None:
                try:
                    on_result(done, len(execution_order), results[index])
                except Exception:
                    pass  # progress reporting must never break a scan
    finally:
        session.close()
    return results


def _normalize_entry(entry: Any) -> JsonDict:
    if isinstance(entry, str):
        template_name = entry
        return {
            "test_id": _default_test_id(template_name),
            "template": _canonical_template(template_name),
            "endpoint": _default_endpoint(template_name),
            "parameters": {},
            "invalid": None if _canonical_template(template_name) else template_name,
        }

    values = _entry_values(entry)
    if values is None:
        return {
            "test_id": "UNKNOWN",
            "template": None,
            "endpoint": "",
            "parameters": {},
            "invalid": "unsupported plan entry type",
        }

    raw_template = (
        values.get("template")
        or values.get("template_name")
        or values.get("name")
        or values.get("test")
        or values.get("test_id")
    )
    template = _canonical_template(raw_template) if raw_template else None
    parameters = _parameters_from(values)
    test_id = str(values.get("test_id") or _default_test_id(raw_template))
    endpoint = values.get("endpoint") or parameters.get("endpoint")

    if endpoint:
        endpoint = str(endpoint).strip()
        parts = endpoint.split(" ", 1)

        if len(parts) == 2 and parts[0].upper() in {
            "GET", "POST", "PUT", "PATCH", "DELETE"
        }:
            endpoint = parts[1].strip()

    if template == "bola" and endpoint:
        # Specs name the path parameter differently ({tx_id},
        # {transaction_id}, ...); the BOLA template substitutes {id}.
        endpoint = re.sub(r"\{[^}]+\}", "{id}", endpoint)

    if not endpoint and template:
        endpoint = _TEMPLATE_DEFAULTS[template]["endpoint"]
    if not endpoint and template:
        endpoint = _TEMPLATE_DEFAULTS[template]["endpoint"]

    return {
        "test_id": test_id,
        "template": template,
        "endpoint": str(endpoint or ""),
        "parameters": parameters,
        "invalid": None if template else str(raw_template or "missing template"),
    }


def _entry_values(entry: Any) -> JsonDict | None:
    if isinstance(entry, Mapping):
        return dict(entry)
    if entry is None or isinstance(entry, (list, tuple, set, int, float, bool)):
        return None

    values: JsonDict = {}
    for key in ("test_id", "template", "template_name", "name", "test", "endpoint", "parameters", "params", "options"):
        if hasattr(entry, key):
            values[key] = getattr(entry, key)
    return values or None


def _parameters_from(values: Mapping[str, Any]) -> JsonDict:
    parameters: JsonDict = {}
    for key in ("parameters", "params", "options"):
        raw = values.get(key)
        if isinstance(raw, Mapping):
            parameters.update(dict(raw))
        elif raw is not None:
            converted = _object_to_dict(raw)
            if converted:
                parameters.update(converted)

    known_keys = {
        "endpoint",
        "user_a_transaction_id",
        "user_b_transaction_id",
        "username",
        "attempts",
        "delay_seconds",
        "query_param",
        "spec_path",
        "candidate_paths",
        "timeout",
        "login_endpoint",
        "profile_endpoint",
    }
    for key in known_keys:
        if key in values and key not in parameters:
            parameters[key] = values[key]
    return parameters


def _object_to_dict(value: Any) -> JsonDict:
    model_dump = getattr(value, "model_dump", None)
    if callable(model_dump):
        try:
            dumped = model_dump()
        except Exception:
            return {}
        return dict(dumped) if isinstance(dumped, Mapping) else {}
    if hasattr(value, "__dict__"):
        return {
            key: item
            for key, item in vars(value).items()
            if not key.startswith("_")
        }
    return {}


def _canonical_template(raw_template: Any) -> str | None:
    if raw_template is None:
        return None
    normalized = str(raw_template).strip().lower().replace("-", "_").replace(" ", "_")
    # Canonical test IDs use hyphens, for example BOLA-001.
    hyphenated = normalized.replace("_", "-")
    return _TEMPLATE_ALIASES.get(normalized) or _TEMPLATE_ALIASES.get(hyphenated)


def _default_test_id(raw_template: Any) -> str:
    template = _canonical_template(raw_template)
    if template:
        return _TEMPLATE_DEFAULTS[template]["test_id"]
    return str(raw_template) if raw_template else "UNKNOWN"


def _default_endpoint(raw_template: Any) -> str:
    template = _canonical_template(raw_template)
    return _TEMPLATE_DEFAULTS[template]["endpoint"] if template else ""


def _execute_entry(
    entry: JsonDict,
    base_url: str,
    creds: Mapping[str, Any],
    session: requests.Session,
    secrets: list[str],
) -> dict:
    template = entry["template"]
    test_id = entry["test_id"]
    endpoint = entry["endpoint"]
    parameters = entry["parameters"]

    if template is None:
        return _error_result(
            test_id,
            endpoint,
            f"Unknown or invalid template: {entry['invalid']}.",
            secrets,
        )

    try:
        timeout = _bounded_timeout(parameters.get("timeout"))
    except ValueError as exc:
        return _error_result(test_id, endpoint, str(exc), secrets)

    try:
        result = _dispatch(
            template, base_url, endpoint, parameters, creds, timeout, session
        )
    except Exception as exc:  # Normalize without exposing secrets or traces.
        return _error_result(
            test_id,
            endpoint,
            f"Template execution failed: {type(exc).__name__}.",
            secrets,
        )

    if isinstance(result, Mapping) and result.get("_runner_error"):
        return _error_result(
            test_id, endpoint, str(result["_runner_error"]), secrets
        )
    return _normalize_result(result, test_id, endpoint, secrets)


def _dispatch(
    template: str,
    base_url: str,
    endpoint: str,
    parameters: Mapping[str, Any],
    creds: Mapping[str, Any],
    timeout: float,
    session: requests.Session,
) -> Any:
    login_endpoint = str(
        parameters.get("login_endpoint") or creds.get("login_endpoint") or "/login"
    )

    if template == "bola":
        user_a = _credential(creds, "user_a") or _credential(creds, "user")
        user_b = _credential(creds, "user_b")
        if user_a is None or user_b is None:
            return {"_runner_error": "BOLA requires user_a and user_b credentials."}
        return run_bola_test(
            base_url=base_url,
            endpoint=endpoint,
            user_a_credentials=user_a,
            user_b_credentials=user_b,
            user_a_transaction_id=parameters.get("user_a_transaction_id"),
            user_b_transaction_id=parameters.get("user_b_transaction_id"),
            login_endpoint=login_endpoint,
            timeout=timeout,
            session=session,
        )

    if template == "bfla":
        credentials = _credential(creds, "user") or _credential(creds, "user_a")
        if credentials is None:
            return {"_runner_error": "BFLA requires normal-user credentials."}
        kwargs: JsonDict = {
            "base_url": base_url,
            "endpoint": endpoint,
            "credentials": credentials,
            "login_endpoint": login_endpoint,
            "timeout": timeout,
            "session": session,
        }
        if parameters.get("profile_endpoint"):
            kwargs["profile_endpoint"] = str(parameters["profile_endpoint"])
        return run_bfla_test(**kwargs)

    if template == "auth":
        return run_auth_test(
            base_url=base_url, endpoint=endpoint, timeout=timeout, session=session
        )

    if template == "rate_limit":
        kwargs = {
            "base_url": base_url,
            "endpoint": endpoint,
            "timeout": timeout,
            "session": session,
        }
        username = parameters.get("username") or _username_from_creds(creds)
        if username:
            kwargs["username"] = str(username)
        if parameters.get("attempts") is not None:
            kwargs["attempts"] = int(parameters["attempts"])
        if parameters.get("delay_seconds") is not None:
            kwargs["delay_seconds"] = float(parameters["delay_seconds"])
        return run_rate_limit_test(**kwargs)

    if template == "mass_assign":
        credentials = _credential(creds, "user") or _credential(creds, "user_a")
        if credentials is None:
            return {"_runner_error": "Mass assignment requires normal-user credentials."}
        return run_mass_assign_test(
            base_url=base_url,
            endpoint=endpoint,
            credentials=credentials,
            login_endpoint=login_endpoint,
            timeout=timeout,
            session=session,
        )

    if template == "injection":
        kwargs = {
            "base_url": base_url,
            "endpoint": endpoint,
            "timeout": timeout,
            "session": session,
        }
        if parameters.get("query_param"):
            kwargs["query_param"] = str(parameters["query_param"])
        return run_injection_test(**kwargs)

    if template == "headers":
        return run_headers_test(
            base_url=base_url, endpoint=endpoint, timeout=timeout, session=session
        )

    if template == "inventory":
        kwargs = {
            "base_url": base_url,
            "timeout": timeout,
            "session": session,
        }
        if parameters.get("spec_path"):
            kwargs["spec_path"] = str(parameters["spec_path"])
        if parameters.get("candidate_paths") is not None:
            candidate_paths = parameters["candidate_paths"]
            if not isinstance(candidate_paths, list) or not all(
                isinstance(path, str) for path in candidate_paths
            ):
                return {"_runner_error": "candidate_paths must be a list of strings."}
            kwargs["candidate_paths"] = candidate_paths
        return run_inventory_test(**kwargs)

    return {"_runner_error": f"Unknown template: {template}."}


def _credential(creds: Mapping[str, Any], key: str) -> Mapping[str, Any] | None:
    value = creds.get(key)
    return value if isinstance(value, Mapping) else None


def _username_from_creds(creds: Mapping[str, Any]) -> str | None:
    for key in ("user", "user_a"):
        credential = _credential(creds, key)
        if credential and credential.get("username"):
            return str(credential["username"])
    return None


def _bounded_timeout(raw_timeout: Any) -> float:
    if raw_timeout is None:
        return DEFAULT_TIMEOUT_SECONDS
    try:
        timeout = float(raw_timeout)
    except (TypeError, ValueError) as exc:
        raise ValueError("Invalid timeout parameter.") from exc
    if timeout <= 0:
        raise ValueError("Timeout must be positive.")
    return min(timeout, MAX_TIMEOUT_SECONDS)


def _validate_base_url(base_url: str) -> str | None:
    if not base_url or not str(base_url).strip():
        return "Invalid base_url: a target URL is required."
    parts = urlsplit(str(base_url).strip())
    if parts.scheme not in {"http", "https"}:
        return "Invalid base_url: only http and https schemes are allowed."
    if not parts.hostname:
        return "Invalid base_url: a host is required."
    if parts.username or parts.password:
        return "Invalid base_url: embedded credentials are not allowed."
    if not _host_allowed(parts.hostname):
        return (
            "Target host is not authorized: only loopback targets or hosts "
            "in ASSURIX_TARGET_ALLOWLIST are allowed."
        )
    return None


def _host_allowed(hostname: str) -> bool:
    host = hostname.strip().lower()
    if host == "localhost":
        return True
    try:
        address = ipaddress.ip_address(host)
        if address.is_loopback:
            return True
    except ValueError:
        pass

    allowlist = {
        item.strip().lower()
        for item in os.getenv("ASSURIX_TARGET_ALLOWLIST", "").split(",")
        if item.strip()
    }
    return host in allowlist


def _normalize_result(
    result: Any, planned_test_id: str, planned_endpoint: str, secrets: list[str]
) -> dict:
    if not isinstance(result, Mapping):
        return _error_result(
            planned_test_id,
            planned_endpoint,
            "Template returned an invalid result.",
            secrets,
        )

    normalized = dict(result)
    status = str(normalized.get("status") or "error")
    if status not in _VALID_STATUSES:
        status = "error"

    severity = str(normalized.get("severity") or "Info")
    if severity not in _VALID_SEVERITIES:
        severity = "Info"

    normalized["test_id"] = planned_test_id or str(normalized.get("test_id") or "UNKNOWN")
    normalized["endpoint"] = str(normalized.get("endpoint") or planned_endpoint or "")
    normalized["status"] = status
    normalized["severity"] = severity
    normalized["request"] = (
        dict(normalized["request"])
        if isinstance(normalized.get("request"), Mapping)
        else {}
    )
    normalized["response"] = (
        dict(normalized["response"])
        if isinstance(normalized.get("response"), Mapping)
        else {}
    )
    normalized["message"] = str(normalized.get("message") or "")
    normalized["evidence"] = (
        dict(normalized["evidence"])
        if isinstance(normalized.get("evidence"), Mapping)
        else {}
    )
    return _sanitize_value(normalized, secrets)


def _error_result(
    test_id: str, endpoint: str, message: str, secrets: list[str]
) -> dict:
    return _sanitize_value(
        {
            "test_id": test_id,
            "endpoint": endpoint,
            "status": "error",
            "severity": "Info",
            "request": {},
            "response": {},
            "message": message,
            "evidence": {},
        },
        secrets,
    )


def _collect_secrets(value: Any) -> list[str]:
    secrets: list[str] = []

    def collect(item: Any, key: str = "") -> None:
        if isinstance(item, Mapping):
            for child_key, child_value in item.items():
                collect(child_value, str(child_key))
        elif isinstance(item, (list, tuple)):
            for child in item:
                collect(child, key)
        elif isinstance(item, str) and item and _is_sensitive_key(key):
            secrets.append(item)

    collect(value)
    return secrets


def _sanitize_value(value: Any, secrets: list[str]) -> Any:
    if isinstance(value, Mapping):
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
    if isinstance(value, tuple):
        return [_sanitize_value(item, secrets) for item in value]
    if isinstance(value, str):
        sanitized = value
        for secret in secrets:
            if secret:
                sanitized = sanitized.replace(secret, REDACTED)
        return sanitized
    return value


def _is_sensitive_key(key: str) -> bool:
    normalized = key.strip().lower().replace("-", "_")
    return normalized in _SENSITIVE_KEYS or any(
        marker in normalized
        for marker in ("authorization", "cookie", "password", "secret", "token")
    )


if __name__ == "__main__":
    sample_plan = [
        {"test_id": "BOLA-001", "template": "bola_swap_id", "endpoint": "/transactions/{id}"},
        "bfla",
        "auth_missing_token",
        "injection_probe",
        "security_headers",
        "undocumented_endpoint",
        "mass_assignment",
        "rate_limit_burst",
    ]
    sample_creds = {
        "user_a": {"username": "alice", "password": "alice123", "transaction_id": 1},
        "user_b": {"username": "bob", "password": "bob123", "transaction_id": 2},
        "user": {"username": "alice", "password": "alice123"},
        "login_endpoint": "/login",
    }
    sample_results = run_plan(
        sample_plan,
        os.getenv("BASE_URL", "http://127.0.0.1:8001"),
        sample_creds,
    )
    print(json.dumps(sample_results, indent=2))
