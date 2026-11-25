"""Unit tests for test planner and deterministic fallback."""

from backend.ai.planner import (
    baseline_tests,
    default_rule_based_plan,
    make_plan,
    summarize_spec,
)
from backend.main import _coerce_tests, _fallback_plan

SAMPLE_SPEC = {
    "openapi": "3.0.0",
    "paths": {
        "/login": {
            "post": {
                "summary": "User login",
                "security": [],
            }
        },
        "/profile": {
            "get": {
                "summary": "Get user profile",
                "security": [{"bearerAuth": []}],
            },
            "put": {
                "summary": "Update user profile",
                "security": [{"bearerAuth": []}],
            },
        },
        "/transactions/{id}": {
            "get": {
                "summary": "Get transaction",
                "security": [{"bearerAuth": []}],
                "parameters": [{"name": "id", "in": "path"}],
            }
        },
        "/admin/system": {
            "get": {
                "summary": "System info",
                "security": [{"bearerAuth": []}],
            }
        },
        "/search": {
            "get": {
                "summary": "Search items",
                "parameters": [{"name": "q", "in": "query"}],
            }
        },
    },
}


def test_summarize_spec():
    summary = summarize_spec(SAMPLE_SPEC)
    endpoints = {e["id"] for e in summary}
    assert "POST /login" in endpoints
    assert "GET /profile" in endpoints
    assert "PUT /profile" in endpoints
    assert "GET /transactions/{id}" in endpoints
    assert "GET /admin/system" in endpoints
    assert "GET /search" in endpoints


def test_default_rule_based_plan():
    summary = summarize_spec(SAMPLE_SPEC)
    plan = default_rule_based_plan(summary)
    by_template = {t.template: t.endpoint for t in plan}
    assert "rate_limit_burst" in by_template
    assert "bola_swap_id" in by_template
    assert "bfla_role_swap" in by_template
    assert "mass_assignment" in by_template
    assert "injection_probe" in by_template
    assert "security_headers" in by_template
    assert "auth_missing_token" in by_template


def test_fallback_plan_in_main():
    tests = _fallback_plan(SAMPLE_SPEC)
    templates = {t.template for t in tests}
    assert "security_headers" in templates
    assert "auth_missing_token" in templates
    assert "bola_swap_id" in templates
    assert "bfla_role_swap" in templates
    assert "rate_limit_burst" in templates
    assert "mass_assignment" in templates
    assert "injection_probe" in templates
    assert "undocumented_endpoint" in templates


def test_coerce_tests_drops_invalid_methods():
    raw = [
        {"endpoint": "GET /transactions/{id}", "owasp": "API1", "template": "bola_swap_id"},
        # POST is not valid for bola_swap_id (GET only)
        {"endpoint": "POST /transactions/{id}", "owasp": "API1", "template": "bola_swap_id"},
        # Hallucinated template
        {"endpoint": "GET /foo", "owasp": "A01", "template": "nonexistent_template"},
    ]
    coerced = _coerce_tests(raw)
    assert len(coerced) == 1
    assert coerced[0].endpoint == "GET /transactions/{id}"
