"""Retest narration for ASSURIX (P3 — AI, stretch).

Narrates a retest diff in under 80 words, using ONLY the diff and
the old / new decisions passed in as facts. The diff and decisions
are computed by P2's deterministic code — this module never
computes them and never states a different decision. Returns None
when the AI is off — the caller then shows the plain diff table.
"""
from __future__ import annotations

import json
from typing import Any

from pydantic import BaseModel, Field

from .llm import ask_llm

NARRATE_SYSTEM = """Narrate a retest in under 80 words using ONLY the data given. Order by risk. Mention counts of fixed, still open and new findings, cite finding IDs, and state the new decision exactly as given. Output JSON: {"text": "..."}"""


class Narration(BaseModel):
    """Short prose narration of a retest."""

    text: str = Field(description="Under 80 words")


def narrate_retest(
    diff: dict[str, Any], old_decision: str, new_decision: str
) -> Narration | None:
    """Narrate a retest from *diff* (fixed / still_open / new lists).

    Returns a Narration, or None when the AI is off / fails.
    """
    facts = json.dumps(
        {"diff": diff, "before": old_decision, "after": new_decision},
        default=str,
    )
    return ask_llm(NARRATE_SYSTEM, facts, Narration)


def template_narration(
    diff: dict[str, Any], old_decision: str, new_decision: str
) -> str:
    """Deterministic, non-AI narration (AI-off fallback)."""
    fixed = diff.get("fixed", []) or []
    still_open = diff.get("still_open", []) or []
    new = diff.get("new", []) or []
    return (
        f"Retest: {len(fixed)} fixed, {len(still_open)} still open, "
        f"{len(new)} new. Decision changed from {old_decision} to {new_decision}."
    )


__all__ = ["Narration", "narrate_retest", "template_narration"]
