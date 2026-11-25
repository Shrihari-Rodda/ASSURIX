"""False-positive triage for ASSURIX (P3 — AI, stretch).

Tags a finding ``likely_real`` or ``needs_human_review`` based on
its evidence. The tag is stored separately as ``ai_triage`` and
NEVER changes the finding's status, severity, or the GO / NO-GO
decision, and never says a finding should be removed. Returns
None when the AI is off — then no tag is shown.
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from .llm import ask_llm
from ..masking import wrap_untrusted

TRIAGE_SYSTEM = """Review one security finding's request/response pair. Decide if the evidence clearly shows the vulnerability. Output JSON: verdict (likely_real or needs_human_review), confidence 0-1, reasoning under 40 words. Never say a finding should be removed."""


class Triage(BaseModel):
    """AI triage tag for one finding — advisory only."""

    verdict: Literal["likely_real", "needs_human_review"]
    confidence: float = Field(ge=0.0, le=1.0)
    reasoning: str = Field(description="Under 40 words")


def triage_finding(finding: Any) -> Triage | None:
    """Triage one finding. *finding* is a dict or a Pydantic model.

    Returns a Triage tag, or None when the AI is off / fails.
    """
    if isinstance(finding, dict):
        meta = {
            "id": finding.get("id"),
            "control": finding.get("control"),
            "test_id": finding.get("test_id"),
            "endpoint": finding.get("endpoint"),
            "severity": finding.get("severity"),
            "status": finding.get("status"),
        }
        evidence = {"request": finding.get("request"), "response": finding.get("response")}
    else:
        meta = {
            "id": getattr(finding, "id", None),
            "control": getattr(finding, "control", None),
            "test_id": getattr(finding, "test_id", None),
            "endpoint": getattr(finding, "endpoint", None),
            "severity": getattr(finding, "severity", None),
            "status": getattr(finding, "status", None),
        }
        evidence = {
            "request": getattr(finding, "request", None),
            "response": getattr(finding, "response", None),
        }
    import json

    user = json.dumps(meta, default=str) + "\n" + wrap_untrusted(evidence)
    return ask_llm(TRIAGE_SYSTEM, user, Triage)


__all__ = ["Triage", "triage_finding"]
