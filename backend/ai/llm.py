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
PROVIDER: str = os.getenv("LLM_PROVIDER", "ollama").lower()
MODEL: str = os.getenv("LLM_MODEL", "llama3.1:8b")
DB_PATH: str = os.getenv("ASSURIX_DB", "assurix.db")

SchemaT = TypeVar("SchemaT")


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


def provider_call(
    system: str, user: str, temperature: float = 0.1, max_tokens: int = 1500
) -> str:
    """Call the configured provider once and return raw text.

    Raises on provider / network / unknown-provider errors; the
    caller (:func:`ask_llm`) turns those into ``None``.
    Provider SDKs are imported lazily so this module imports fine
    even when anthropic / openai are not installed (e.g. Ollama-only
    or AI-off setups).
    """
    if PROVIDER == "anthropic":
        import anthropic

        client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY
        resp = client.messages.create(
            model=MODEL,
            max_tokens=max_tokens,
            temperature=temperature,
            system=system,
            messages=[{"role": "user", "content": user}],
        )
        return "".join(b.text for b in resp.content if b.type == "text")

    if PROVIDER == "openai":
        from openai import OpenAI

        client = OpenAI()  # reads OPENAI_API_KEY
        resp = client.chat.completions.create(
            model=MODEL,
            temperature=temperature,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        )
        return resp.choices[0].message.content or ""

    if PROVIDER == "ollama":
        resp = httpx.post(
            "http://localhost:11434/api/chat",
            timeout=180,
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

    if PROVIDER == "gemini":
        # Free option: Google Gemini via its REST API, no SDK needed.
        # Get a free key from Google AI Studio and set GEMINI_API_KEY.
        # Model example: gemini-3.8-flash (free tier). Note: gemini-2.5-flash
        # was retired for new users (Google returns 404 for it); use 3.8.
        key = os.getenv("GEMINI_API_KEY", "")
        if not key:
            raise ValueError("GEMINI_API_KEY is not set")
        resp = httpx.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
            timeout=180,
            headers={"x-goog-api-key": key, "Content-Type": "application/json"},
            json={
                "contents": [
                    {"parts": [{"text": system + "\n\n" + user}]}
                ],
                "generationConfig": {
                    "temperature": temperature,
                    "maxOutputTokens": max_tokens,
                },
            },
        )
        resp.raise_for_status()
        data = resp.json()
        try:
            # Join ALL text parts: Gemini sometimes splits a reply into
            # several parts, and taking only parts[0] cut answers off
            # mid-sentence (e.g. ending in "failed because").
            parts = data["candidates"][0]["content"].get("parts", [])
            text = "".join(
                p.get("text", "") for p in parts if isinstance(p, dict)
            )
            if not text:
                raise ValueError(f"Unexpected Gemini response: {data!r}")
            return text
        except (KeyError, IndexError, TypeError) as exc:
            raise ValueError(f"Unexpected Gemini response: {data!r}") from exc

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
            return out
        except Exception:
            raw = None  # force a fresh call on the retry, then give up
            if attempt == 0:
                # Brief pause before the retry: a 503 / rate-limit from
                # the provider is usually temporary and clears in seconds.
                time.sleep(5)
    return None


__all__ = [
    "AI_ENABLED",
    "PROVIDER",
    "MODEL",
    "DB_PATH",
    "ask_llm",
    "provider_call",
    "extract_json",
    "cache_get",
    "cache_set",
]