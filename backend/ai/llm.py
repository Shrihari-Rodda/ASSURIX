"""Provider-agnostic LLM layer for ASSURIX (P3 — AI).

Every AI feature in the project goes through :func:`ask_llm` in this
file — nothing else talks to a provider directly.

Chosen by the user: **no API key yet, so AI is OFF by default**
(``AI_ENABLED=0``) and the provider is Ollama (local) when it is
turned on. To use a hosted provider, copy ``.env.example`` to
``.env`` and set ``AI_ENABLED=1``, ``LLM_PROVIDER=anthropic`` (or
``openai`` or ``gemini``) and ``LLM_MODEL`` to a current model name,
plus the key. Gemini is the free option: get a free key from
Google AI Studio (https://aistudio.google.com) and set
``GEMINI_API_KEY`` — no payment needed for the free tier.

Guarantees:
- ``ask_llm`` returns a validated Pydantic object, a plain string,
  or ``None`` on any failure. It never raises for a provider error.
- One retry, then ``None`` — the caller must use its deterministic
  fallback (rule-based plan / static chat answer / template text).
- Responses are cached by a SHA-256 hash of provider + model +
  system + user, in SQLite table ``ai_cache``. Only validated
  output is cached.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import time
from typing import Any, TypeVar

import httpx

try:  # python-dotenv is optional; env vars also work without it.
    from dotenv import load_dotenv

    # override=True: .env wins over a stray AI_ENABLED=0 set in
    # Windows itself (system / PowerShell env vars otherwise beat .env
    # and AI stays off even though .env says AI_ENABLED=1).
    load_dotenv(override=True)
except Exception:  # pragma: no cover - dotenv missing is fine
    pass

# Default OFF: the user has no key yet. Ollama is the local fallback
# provider when AI is switched on, so nothing needs a key by default.
# Accepts 1 / true / yes / on (case-insensitive) — "True" alone used to fail silently.
AI_ENABLED: bool = os.getenv("AI_ENABLED", "0").strip().lower() in (
    "1",
    "true",
    "yes",
    "on",
)
PROVIDER: str = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
_DEFAULT_MODELS = {
    "ollama": "llama3.1:8b",
    "gemini": "gemini-2.5-flash",
    "openai": "gpt-4o-mini",
    "anthropic": "claude-3-5-sonnet-latest",
    "groq": "llama-3.1-8b-instant",
    "openrouter": "meta-llama/llama-3.3-70b-instruct:free",
}
MODEL: str = (os.getenv("LLM_MODEL", "") or "").strip() or _DEFAULT_MODELS.get(PROVIDER, "gemini-2.5-flash")
DB_PATH: str = os.getenv("ASSURIX_DB", "assurix.db")

SchemaT = TypeVar("SchemaT")

# Last observed provider outcome. Health reports configuration separately
# from availability: ai_available stays None until a real call is made.
_LAST_STATUS: dict[str, Any] = {
    "available": None,
    "checked_at": None,
    "error": None,
    "model_used": None,
}


def _record_success(model_used: str | None = None) -> None:
    _LAST_STATUS.update(
        available=True,
        checked_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        error=None,
        model_used=model_used or MODEL,
    )


def _safe_provider_message(exc: Exception) -> str:
    """Short, credential-free description of a provider failure."""
    response = getattr(exc, "response", None)
    status = getattr(response, "status_code", None)
    detail = ""
    if response is not None:
        try:
            detail = str(response.json().get("error", {}).get("message", ""))[:200]
        except Exception:
            detail = ""
    if status == 404:
        base = "Model not found for this API key"
    elif status in (401, 403):
        base = "Provider rejected the API key or permissions"
    elif status == 429:
        base = "Provider quota or rate limit exhausted"
    elif status == 400:
        base = "Provider rejected the request"
    elif status and status >= 500:
        base = "Provider server error"
    elif isinstance(exc, httpx.TimeoutException):
        base = "Provider request timed out"
    elif isinstance(exc, httpx.ConnectError):
        base = "Could not connect to provider"
    elif isinstance(exc, ValueError) and "is not set" in str(exc):
        base = str(exc)
    elif isinstance(exc, ValueError) and "Unexpected Gemini response" in str(exc):
        base = "Provider returned an unexpected response"
    else:
        base = f"Provider call failed ({type(exc).__name__})"
    if status:
        base += f" (HTTP {status})"
    if detail and detail not in base:
        base += f": {detail}"
    return base


def _record_error(exc: Exception) -> str:
    message = _safe_provider_message(exc)
    _LAST_STATUS.update(
        available=False,
        checked_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        error=message,
    )
    return message


def last_status() -> dict[str, Any]:
    """Copy of the last observed provider outcome (no secrets)."""
    return dict(_LAST_STATUS)


def last_error() -> str | None:
    return _LAST_STATUS.get("error")


def _db() -> sqlite3.Connection:
    """Open (and create if needed) the cache database."""
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.execute(
        "CREATE TABLE IF NOT EXISTS ai_cache "
        "(key TEXT PRIMARY KEY, output TEXT)"
    )
    conn.commit()
    return conn


def cache_get(key: str) -> str | None:
    """Return the cached raw LLM output for *key*, or None."""
    try:
        conn = _db()
        row = conn.execute(
            "SELECT output FROM ai_cache WHERE key=?", (key,)
        ).fetchone()
        conn.close()
        return row[0] if row else None
    except Exception:
        return None


def cache_set(key: str, output: str) -> None:
    """Store *output* under *key*. Failures are ignored (cache is best-effort)."""
    try:
        conn = _db()
        conn.execute(
            "INSERT OR REPLACE INTO ai_cache (key, output) VALUES (?, ?)",
            (key, output),
        )
        conn.commit()
        conn.close()
    except Exception:
        pass


def _gemini_generate(model_name: str, key: str, system: str, user: str,
                     temperature: float, max_tokens: int) -> str:
    resp = httpx.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent",
        timeout=30.0,
        headers={"x-goog-api-key": key, "Content-Type": "application/json"},
        json={
            "contents": [{"parts": [{"text": system + "\n\n" + user}]}],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        },
    )
    resp.raise_for_status()
    data = resp.json()
    try:
        parts = data["candidates"][0]["content"].get("parts", [])
        text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
        if not text:
            raise ValueError("Unexpected Gemini response")
        return text
    except (KeyError, IndexError, TypeError) as exc:
        raise ValueError("Unexpected Gemini response") from exc


def _gemini_supported_model(key: str) -> str | None:
    """Pick a generateContent-capable model this key can actually use."""
    resp = httpx.get(
        "https://generativelanguage.googleapis.com/v1beta/models",
        timeout=15.0,
        headers={"x-goog-api-key": key},
    )
    resp.raise_for_status()
    names = []
    for model in resp.json().get("models", []):
        methods = model.get("supportedGenerationMethods") or []
        if "generateContent" in methods:
            names.append(str(model.get("name", "")).removeprefix("models/"))
    for preferred in (
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash",
        "gemini-2.0-flash-lite",
    ):
        if preferred in names:
            return preferred
    flash = [n for n in names if "flash" in n and "image" not in n]
    return flash[0] if flash else (names[0] if names else None)


def _gemini_call(system: str, user: str, temperature: float, max_tokens: int) -> str:
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key:
        raise ValueError("GEMINI_API_KEY is not set")
    model_name = MODEL.strip().removeprefix("models/")
    try:
        text = _gemini_generate(model_name, key, system, user, temperature, max_tokens)
        _record_success(model_name)
        return text
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code != 404:
            raise
        # Configured model is unavailable for this key: resolve one the
        # key supports and retry once instead of failing every plan.
        resolved = _gemini_supported_model(key)
        if not resolved or resolved == model_name:
            raise
        text = _gemini_generate(resolved, key, system, user, temperature, max_tokens)
        _record_success(resolved)
        return text


def _openai_compatible_supported_model(chat_url: str, key: str) -> str | None:
    """Pick a chat model this key can use from the provider's /models list."""
    models_url = chat_url.rsplit("/chat/completions", 1)[0] + "/models"
    resp = httpx.get(
        models_url,
        timeout=15.0,
        headers={"Authorization": f"Bearer {key}"},
    )
    resp.raise_for_status()
    names = [str(m.get("id", "")) for m in resp.json().get("data", [])]
    for preferred in (
        "llama-3.1-8b-instant",
        "openai/gpt-oss-20b",
        "openai/gpt-oss-120b",
        "llama-3.3-70b-versatile",
        "meta-llama/llama-3.3-70b-instruct:free",
    ):
        if preferred in names:
            return preferred
    chat = [n for n in names if "whisper" not in n and "guard" not in n]
    return chat[0] if chat else None


def _openai_compatible_call(system: str, user: str, temperature: float,
                            max_tokens: int) -> str:
    """Groq / OpenRouter chat completions (OpenAI-compatible REST)."""
    if PROVIDER == "groq":
        key = os.getenv("GROQ_API_KEY", "").strip()
        url = "https://api.groq.com/openai/v1/chat/completions"
        key_name = "GROQ_API_KEY"
    else:
        key = os.getenv("OPENROUTER_API_KEY", "").strip()
        url = "https://openrouter.ai/api/v1/chat/completions"
        key_name = "OPENROUTER_API_KEY"
    if not key:
        raise ValueError(f"{key_name} is not set")
    resp = httpx.post(
        url,
        timeout=30.0,
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        json={
            "model": MODEL,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        },
    )
    if resp.status_code == 404:
        resolved = _openai_compatible_supported_model(url, key)
        if resolved and resolved != MODEL:
            retry = httpx.post(
                url,
                timeout=30.0,
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                json={
                    "model": resolved,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                },
            )
            retry.raise_for_status()
            _record_success(resolved)
            return retry.json()["choices"][0]["message"]["content"] or ""
    resp.raise_for_status()
    data = resp.json()
    try:
        return data["choices"][0]["message"]["content"] or ""
    except (KeyError, IndexError, TypeError) as exc:
        raise ValueError(f"Unexpected {PROVIDER} response") from exc


def provider_call(
    system: str, user: str, temperature: float = 0.1, max_tokens: int = 1500
) -> str:
    """Call the configured provider once and return raw text.

    Raises on provider / network / unknown-provider errors; the
    caller (:func:`ask_llm`) turns those into ``None``.
    All providers use plain HTTPS via httpx, so no provider SDK
    needs to be installed.
    """
    if PROVIDER == "anthropic":
        key = os.getenv("ANTHROPIC_API_KEY", "").strip()
        if not key:
            raise ValueError("ANTHROPIC_API_KEY is not set")
        resp = httpx.post(
            "https://api.anthropic.com/v1/messages",
            timeout=30.0,
            headers={
                "x-api-key": key,
                "anthropic-version": "2023-06-01",
                "Content-Type": "application/json",
            },
            json={
                "model": MODEL,
                "max_tokens": max_tokens,
                "temperature": temperature,
                "system": system,
                "messages": [{"role": "user", "content": user}],
            },
        )
        resp.raise_for_status()
        data = resp.json()
        return "".join(
            b.get("text", "") for b in data.get("content", [])
            if isinstance(b, dict) and b.get("type") == "text"
        )

    if PROVIDER == "openai":
        key = os.getenv("OPENAI_API_KEY", "").strip()
        if not key:
            raise ValueError("OPENAI_API_KEY is not set")
        resp = httpx.post(
            "https://api.openai.com/v1/chat/completions",
            timeout=30.0,
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json={
                "model": MODEL,
                "temperature": temperature,
                "max_tokens": max_tokens,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            },
        )
        resp.raise_for_status()
        data = resp.json()
        return data["choices"][0]["message"]["content"] or ""

    if PROVIDER == "ollama":
        resp = httpx.post(
            "http://localhost:11434/api/chat",
            timeout=60,
            json={
                "model": MODEL,
                "stream": False,
                "options": {"temperature": temperature},
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            },
        )
        resp.raise_for_status()
        return resp.json()["message"]["content"]

    if PROVIDER in ("groq", "openrouter"):
        return _openai_compatible_call(system, user, temperature, max_tokens)

    if PROVIDER == "gemini":
        return _gemini_call(system, user, temperature, max_tokens)

    raise ValueError(f"Unknown LLM_PROVIDER: {PROVIDER!r}")


def extract_json(raw: str) -> str:
    """Extract the JSON object from *raw*, stripping ``` fences."""
    text = re.sub(r"^```(?:json)?|```$", "", raw.strip(), flags=re.M).strip()
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end != -1 and end > start:
        return text[start : end + 1]
    return text


def ask_llm(
    system: str, user: str, schema: Any = None, temperature: float = 0.1
) -> Any:
    """Ask the LLM once (plus one retry). Return validated output or None.

    - ``schema`` is a Pydantic model class: the output is validated
      with ``schema.model_validate_json(...)`` and that object is
      returned.
    - ``schema`` is None: the raw string is returned.
    - Any failure (AI off, provider error, invalid JSON, validation
      error) after one retry returns ``None``. Never raises.
    """
    if not AI_ENABLED:
        return None

    key = hashlib.sha256(
        (PROVIDER + MODEL + system + user).encode()
    ).hexdigest()

    raw: str | None = cache_get(key)
    for attempt in range(2):
        try:
            if raw is None:
                extra = (
                    ""
                    if attempt == 0
                    else "\nReturn valid JSON only, matching the schema."
                )
                raw = provider_call(
                    system,
                    user + extra,
                    temperature if attempt == 0 else 0,
                )
            if schema is not None:
                out = schema.model_validate_json(extract_json(raw))
            else:
                out = raw
            cache_set(key, raw)  # cache only validated output
            _record_success()
            return out
        except Exception as exc:
            if schema is not None and raw is not None:
                _LAST_STATUS.update(
                    available=False,
                    checked_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    error="Provider returned output that failed schema validation",
                )
            else:
                _record_error(exc)
            raw = None  # force a fresh call on the retry, then give up
            if attempt == 0:
                # Brief pause before the retry: a 503 / rate-limit from
                # the provider is usually temporary and clears in seconds.
                time.sleep(1)
    return None


def test_connection() -> dict[str, Any]:
    """Real minimal provider request, only when explicitly triggered."""
    started = time.time()
    if not AI_ENABLED:
        return {"ok": False, "provider": PROVIDER, "model": MODEL,
                "error": "AI is disabled (AI_ENABLED=0)"}
    cfg = config_error()
    if cfg:
        return {"ok": False, "provider": PROVIDER, "model": MODEL, "error": cfg}
    try:
        provider_call("You are a connectivity check.", "Reply with OK.", 0, 16)
        return {
            "ok": True,
            "provider": PROVIDER,
            "model": _LAST_STATUS.get("model_used") or MODEL,
            "latency_ms": round((time.time() - started) * 1000),
            "checked_at": _LAST_STATUS.get("checked_at"),
            "error": None,
        }
    except Exception as exc:
        error = _record_error(exc)
        return {
            "ok": False,
            "provider": PROVIDER,
            "model": MODEL,
            "latency_ms": round((time.time() - started) * 1000),
            "checked_at": _LAST_STATUS.get("checked_at"),
            "error": error,
        }


def config_error() -> str | None:
    """Return a clear configuration problem, or None when AI can run.

    Lets the API report a missing key or unknown provider explicitly
    instead of failing silently inside a chat or planning request.
    Never includes key material in the message.
    """
    if not AI_ENABLED:
        return None
    if PROVIDER not in _DEFAULT_MODELS:
        return f"Unknown LLM_PROVIDER: {PROVIDER!r}"
    required_key = {
        "gemini": "GEMINI_API_KEY",
        "openai": "OPENAI_API_KEY",
        "anthropic": "ANTHROPIC_API_KEY",
        "groq": "GROQ_API_KEY",
        "openrouter": "OPENROUTER_API_KEY",
    }.get(PROVIDER)
    if required_key and not os.getenv(required_key, ""):
        return f"{required_key} is not set"
    return None


__all__ = [
    "AI_ENABLED",
    "PROVIDER",
    "MODEL",
    "DB_PATH",
    "ask_llm",
    "config_error",
    "test_connection",
    "last_status",
    "last_error",
    "provider_call",
    "extract_json",
    "cache_get",
    "cache_set",
]