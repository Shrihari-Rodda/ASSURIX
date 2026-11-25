"""P3 assistant tests: chatbot + hacker plan (AI off).

Run from the assurix/ folder:
    python -m pytest tests/test_p3_assistant.py tests/test_p3_ai.py -v

All tests run with AI_ENABLED=0. The chatbot and the hacker plan
must work with AI off, from findings only — never inventing a
finding, a status, or a decision.
"""
from __future__ import annotations

import importlib
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["AI_ENABLED"] = "0"

from backend.ai.chat import answer_from_findings, chat  # noqa: E402
from backend.ai.explain import (  # noqa: E402
    attack_plan,
    explain_failure,
    template_attack_plan,
)

# Force AI off for these tests even when the repo .env says AI_ENABLED=1.
# llm.py loads .env with override=True, so the os.environ line above no
# longer wins on its own. Patch the import-time flags directly (chat keeps
# its own copy of the flag; importlib is needed because `chat` is also the
# name of a function exported by backend.ai, shadowing the submodule).
import backend.ai.llm as _llm_mod  # noqa: E402

_llm_mod.AI_ENABLED = False
importlib.import_module("backend.ai.chat").AI_ENABLED = False

FINDINGS = [
    {
        "id": "F-07",
        "run_id": 1,
        "control": "API1",
        "test_id": "bola_swap_id",
        "endpoint": "GET /transactions/{tx_id}",
        "status": "failed",
        "severity": "High",
        "title": "BOLA on transaction",
        "remediation": "Check ownership on every object access.",
        "request": {"method": "GET"},
        "response": {"status": 200, "body": '{"id": 102, "owner": 2}'},
        "timestamp": "2026-11-25T10:00:00Z",
    },
    {
        "id": "F-03",
        "run_id": 1,
        "control": "API2",
        "test_id": "auth_missing_token",
        "endpoint": "GET /admin/users",
        "status": "failed",
        "severity": "High",
        "title": "Missing auth token accepted",
        "remediation": "Require and validate a token on every protected endpoint.",
        "request": {"method": "GET"},
        "response": {"status": 200},
        "timestamp": "2026-11-25T10:00:00Z",
    },
    {
        "id": "F-11",
        "run_id": 1,
        "control": "A02",
        "test_id": "security_headers",
        "endpoint": "GET /transactions",
        "status": "passed",
        "severity": "Low",
        "title": "Security headers present",
        "remediation": "",
        "request": {},
        "response": {"status": 200},
        "timestamp": "2026-11-25T10:00:00Z",
    },
]


def test_chat_lists_which_tests_failed():
    ans = answer_from_findings("Which tests failed?", FINDINGS, {"decision": "NO-GO"})
    assert "F-07" in ans
    assert "F-03" in ans
    # Passed test must not be listed as failed.
    assert "F-11" not in ans
    assert "NO-GO" in ans


def test_chat_why_did_f07_fail():
    ans = answer_from_findings("Why did F-07 fail?", FINDINGS)
    assert "F-07" in ans
    assert "GET /transactions/{tx_id}" in ans
    assert "High" in ans
    assert "Check ownership" in ans


def test_chat_how_to_fix_f07():
    ans = answer_from_findings("How do I fix F-07?", FINDINGS)
    assert "Check ownership on every object access" in ans


def test_chat_hacker_plan_for_f07():
    ans = answer_from_findings("How would a hacker exploit F-07?", FINDINGS)
    assert "Hacker plan" in ans
    assert "Change the ID" in ans or "change" in ans.lower()
    assert "Check ownership" in ans


def test_chat_hacker_plan_without_id_uses_worst():
    ans = answer_from_findings("Show me the hacker plan.", FINDINGS)
    assert "Hacker plan" in ans
    assert "F-07" in ans or "F-03" in ans


def test_chat_unknown_id_does_not_invent():
    ans = answer_from_findings("Why did F-99 fail?", FINDINGS)
    assert "F-99" in ans
    assert "do not have F-99" in ans
    assert "F-07" in ans  # it points to the real failed findings instead


def test_chat_no_failures():
    passed_only = [f for f in FINDINGS if f["status"] == "passed"]
    ans = answer_from_findings("Which tests failed?", passed_only, {"decision": "GO"})
    assert "No tests failed" in ans


def test_template_attack_plan_bola():
    plan = template_attack_plan(FINDINGS[0])
    assert plan.finding_id == "F-07"
    assert len(plan.steps) >= 3
    assert any("ID" in s for s in plan.steps)
    assert "ownership" in plan.fix.lower()


def test_attack_plan_works_with_ai_off():
    # attack_plan() must never return None — template is the fallback.
    plan = attack_plan(FINDINGS[0])
    assert plan is not None
    assert plan.finding_id == "F-07"
    assert plan.steps


def test_explain_failure_works_with_ai_off():
    text = explain_failure(FINDINGS[0])
    assert "F-07" in text
    assert "GET /transactions/{tx_id}" in text
    assert "Check ownership" in text


def test_chat_entry_point_with_findings_ai_off():
    out = chat("Which tests failed?", run_id=1, findings=FINDINGS, decision={"decision": "NO-GO"})
    assert out["ai_generated"] is False
    assert "F-07" in out["answer"]
    assert "F-03" in out["answer"]


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    failed = 0
    for fn in tests:
        try:
            fn()
            print(f"PASS {fn.__name__}")
        except Exception as exc:  # noqa: BLE001
            failed += 1
            print(f"FAIL {fn.__name__}: {exc}")
    print(f"{len(tests) - failed}/{len(tests)} passed")
    raise SystemExit(1 if failed else 0)