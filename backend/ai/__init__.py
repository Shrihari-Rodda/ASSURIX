"""ASSURIX AI layer (P3). AI proposes, tests verify, rules decide."""
from .chat import answer_from_findings, chat, chat_retrieval, chat_tools
from .explain import (
    AttackPlan,
    Explanation,
    attack_plan,
    explain_failure,
    explain_finding,
    template_attack_plan,
    template_explanation,
)
from .llm import AI_ENABLED, MODEL, PROVIDER, ask_llm
from .narrate import Narration, narrate_retest, template_narration
from .planner import PlannedTest, TestPlan, make_plan, summarize_spec
from .triage import Triage, triage_finding

__all__ = [
    "AI_ENABLED",
    "PROVIDER",
    "MODEL",
    "ask_llm",
    "PlannedTest",
    "TestPlan",
    "make_plan",
    "summarize_spec",
    "chat",
    "chat_tools",
    "chat_retrieval",
    "answer_from_findings",
    "Explanation",
    "explain_finding",
    "template_explanation",
    "AttackPlan",
    "attack_plan",
    "template_attack_plan",
    "explain_failure",
    "Triage",
    "triage_finding",
    "Narration",
    "narrate_retest",
    "template_narration",
]