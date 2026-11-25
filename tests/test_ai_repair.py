"""AI repair regressions: model resolution, diagnostics, new endpoints."""

import httpx
import pytest
from fastapi.testclient import TestClient

import backend.ai.llm as llm
from backend.main import app


class _Resp:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError(
                "error", request=httpx.Request("POST", "https://x"), response=self
            )

    def json(self):
        return self._payload


def test_gemini_404_resolves_supported_model(monkeypatch):
    monkeypatch.setattr(llm, "AI_ENABLED", True)
    monkeypatch.setattr(llm, "PROVIDER", "gemini")
    monkeypatch.setattr(llm, "MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    calls = []

    def fake_post(url, **kwargs):
        calls.append(url)
        if "gemini-3.5-flash-lite" in url:
            return _Resp(404, {"error": {"message": "model not found"}})
        return _Resp(
            200,
            {"candidates": [{"content": {"parts": [{"text": "OK"}]}}]},
        )

    def fake_get(url, **kwargs):
        return _Resp(
            200,
            {
                "models": [
                    {
                        "name": "models/gemini-2.5-flash",
                        "supportedGenerationMethods": ["generateContent"],
                    }
                ]
            },
        )

    monkeypatch.setattr(llm.httpx, "post", fake_post)
    monkeypatch.setattr(llm.httpx, "get", fake_get)
    assert llm.provider_call("sys", "user") == "OK"
    assert llm.last_status()["available"] is True
    assert llm.last_status()["model_used"] == "gemini-2.5-flash"
    assert len(calls) == 2


def test_ai_test_reports_disabled(monkeypatch):
    monkeypatch.setattr(llm, "AI_ENABLED", False)
    result = llm.test_connection()
    assert result["ok"] is False
    assert "disabled" in result["error"]


def test_health_distinguishes_config_from_availability():
    with TestClient(app) as client:
        health = client.get("/health").json()
    assert "ai_config_error" in health
    assert "ai_available" in health
    assert "ai_last_error" in health


def test_project_update_delete_and_dashboard():
    payload = {
        "name": "crud",
        "base_url": "http://127.0.0.1:8001",
        "spec": {"paths": {"/profile": {"get": {}}}},
        "credentials": {},
        "authorized": True,
    }
    with TestClient(app) as client:
        pid = client.post("/projects", json=payload).json()["id"]
        updated = client.put(
            f"/projects/{pid}", json={**payload, "name": "crud-2"}
        )
        assert updated.status_code == 200
        dash = client.get("/dashboard").json()
        assert dash["total_projects"] >= 1
        assert client.delete(f"/projects/{pid}").status_code == 200
        assert client.get(f"/projects/{pid}").status_code == 404
