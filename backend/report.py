"""HTML/PDF VAPT report rendering for Assurix.

One self-contained Jinja2 template with inline printable CSS. The executive
summary uses ai.explain.executive_summary when available (labelled
"AI-generated"), otherwise a deterministic template sentence. All evidence
in the report is masked and truncated; everything is HTML-escaped.
"""

import json
from collections import Counter
from typing import Any

from jinja2 import Environment

from backend import coverage as coverage_mod
from backend import db, diff as diff_mod

_EXCERPT_CHARS = 600  # per evidence excerpt inside the report

_TEMPLATE = """<!doctype html>
<html><head><meta charset="utf-8">
<title>Assurix Report - Run {{ run_id }}</title>
<style>
 body{font-family:'Segoe UI',Arial,sans-serif;margin:24px;color:#111827;font-size:14px}
 h1{font-size:22px;margin:0 0 4px} h2{font-size:17px;margin-top:28px;border-bottom:2px solid #e5e7eb;padding-bottom:4px}
 .meta{color:#6b7280;font-size:12px}
 .banner{padding:14px 18px;border-radius:8px;color:#fff;font-size:18px;font-weight:700;margin:16px 0}
 .go{background:#16a34a}.nogo{background:#dc2626}.pending{background:#6b7280}
 table{border-collapse:collapse;width:100%;margin:10px 0}
 th,td{border:1px solid #e5e7eb;padding:6px 8px;text-align:left;vertical-align:top;font-size:12px}
 th{background:#f3f4f6}
 .chip{display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:600;color:#fff}
 .passed{background:#16a34a}.failed{background:#dc2626}.partial{background:#d97706}
 .not__tested{background:#6b7280}.not__applicable{background:#94a3b8}.error{background:#dc2626}
 .sev-Critical{background:#7f1d1d}.sev-High{background:#dc2626}.sev-Medium{background:#d97706}
 .sev-Low{background:#2563eb}.sev-Info{background:#6b7280}
 pre{background:#0f172a;color:#e2e8f0;padding:8px;border-radius:6px;font-size:11px;
     overflow:auto;white-space:pre-wrap;word-break:break-word}
 .finding{border:1px solid #e5e7eb;border-radius:8px;padding:12px;margin:10px 0;page-break-inside:avoid}
 .ai{background:#fef9c3;border-left:4px solid #d97706;padding:6px 10px;margin:6px 0;font-size:12px}
 ul{margin:6px 0} .muted{color:#6b7280;font-size:12px}
</style></head>
<body>
<h1>Assurix - VAPT &amp; Release Decision Report</h1>
<div class="meta">Run #{{ run_id }} | Project: {{ project_name }} | Target: {{ base_url }}
 | Generated: {{ generated }}{% if previous_run_id %} | Retest of run #{{ previous_run_id }}{% endif %}</div>

<div class="banner {{ decision_class }}">{{ decision }} - release decision: {{ decision }}</div>
<ul>{% for r in reasons %}<li>{{ r }}</li>{% endfor %}</ul>
{% if warnings %}<p><b>Warnings:</b></p>
<ul>{% for w in warnings %}<li>{{ w }}</li>{% endfor %}</ul>{% endif %}

<h2>Executive summary
 {% if ai_summary_ai %}<span class="chip sev-Info">AI-generated</span>
 {% else %}<span class="muted">(deterministic)</span>{% endif %}</h2>
<p>{{ ai_summary }}</p>

<h2>OWASP coverage matrix (20 controls)</h2>
<table>
<tr><th>Control</th><th>Name</th><th>Tests</th><th>Status</th><th>Findings</th><th>Reason</th></tr>
{% for c in coverage_rows %}
<tr><td><b>{{ c.id }}</b></td><td>{{ c.name }}</td><td>{{ c.tests }}</td>
<td><span class="chip {{ c.status_class }}">{{ c.status }}</span></td>
<td>{{ c.finding_ids }}</td><td>{{ c.reason }}</td></tr>
{% endfor %}
</table>

<h2>Findings ({{ findings|length }})</h2>
{% for f in findings %}
<div class="finding">
 <b>{{ f.id }}</b> <span class="chip sev-{{ f.severity }}">{{ f.severity }}</span>
 <span class="chip {{ f.status_class }}">{{ f.status }}</span> | {{ f.endpoint }}<br>
 <b>{{ f.title }}</b> <span class="muted">({{ f.control }} via {{ f.test_id }})</span>
 {% if f.status == 'failed' %}
 <p><b>Remediation:</b> {{ f.remediation }}</p>
 {% elif f.status == 'passed' %}
 <p class="muted"><b>Verdict:</b> {{ f.remediation }}</p>
 {% elif f.status == 'error' %}
 <p class="muted"><b>Error note:</b> {{ f.remediation }}</p>
 {% else %}
 <p class="muted">{{ f.remediation }}</p>
 {% endif %}
 {% if f.ai_explanation %}<div class="ai">AI-generated explanation: {{ f.ai_explanation }}</div>{% endif %}
 <div class="muted">Evidence (masked, truncated):</div>
 <pre>Request: {{ f.request_excerpt }}</pre>
 <pre>Response: {{ f.response_excerpt }}</pre>
</div>
{% else %}<p class="muted">No findings recorded.</p>{% endfor %}

{% if diff %}
<h2>Retest comparison (vs run #{{ previous_run_id }})</h2>
<p>{{ diff.summary.fixed }} fixed | {{ diff.summary.still_open }} still open
 | {{ diff.summary.new }} new</p>
<ul>
{% if diff.fixed %}<li><b>Fixed:</b> {{ diff.fixed|join(', ') }}</li>{% endif %}
{% if diff.still_open %}<li><b>Still open:</b> {{ diff.still_open|join(', ') }}</li>{% endif %}
{% if diff.new %}<li><b>New:</b> {{ diff.new|join(', ') }}</li>{% endif %}
</ul>
{% endif %}

<h2>Scope &amp; limitations</h2>
<ul>
 <li>Scope: {{ project_name }} ({{ base_url }}), {{ spec_paths }} documented
     endpoints; automated black-box tests only.</li>
 <li>Only whitelisted, non-destructive checks were executed; all stored
     evidence is masked and truncated.</li>
 <li>A08, A09 and API10 cannot be verified black-box and are reported as
     not applicable.</li>
 <li>Controls marked not_tested had no automated check in this run; an
     untested control is not proof of compliance.</li>
 {% if has_ai %}<li>Sections labelled <b>AI-generated</b> came from an LLM;
     they never changed test statuses, severities or the release decision.</li>{% endif %}
</ul>
<p class="muted">Generated by Assurix. The decision was computed by
deterministic rules from stored, evidence-backed findings.</p>
</body></html>"""


def _excerpt(value: Any, limit: int = _EXCERPT_CHARS) -> str:
    """Serialize a masked evidence object and truncate it for the report."""
    text = value if isinstance(value, str) else json.dumps(
        value, ensure_ascii=False, indent=2, default=str)
    if len(text) > limit:
        text = text[:limit] + " [truncated]"
    return text


def _deterministic_summary(ctx: dict) -> str:
    """Rule-based executive summary used whenever the AI layer is off."""
    cov = ctx.get("coverage") or {}
    counts = Counter((entry or {}).get("status") for entry in cov.values())
    decision = (ctx.get("decision") or {}).get("decision", "unknown")
    sentence = (
        f"Assurix evaluated {len(cov)} OWASP controls: "
        f"{counts.get('passed', 0)} passed, {counts.get('failed', 0)} failed, "
        f"{counts.get('partial', 0)} partial, "
        f"{counts.get('not_tested', 0)} not tested and "
        f"{counts.get('not_applicable', 0)} not applicable. "
        f"The release decision is {decision}"
    )
    reasons = (ctx.get("decision") or {}).get("reasons") or []
    if reasons:
        return sentence + ". " + reasons[0]
    return sentence + " because no blocking rule was triggered."


def _executive_summary(ctx: dict) -> tuple[str, bool]:
    """Return (summary, ai_generated) using ai.explain when available."""
    try:
        from backend.ai import explain  # guarded optional dependency
        text = explain.executive_summary(ctx)
        if isinstance(text, str) and text.strip():
            return text.strip(), True
    except Exception:
        pass
    return _deterministic_summary(ctx), False


def _gather(run_id: int) -> dict:
    """Collect everything the template needs; raise ValueError if no run."""
    run = db.get_run(run_id)
    if run is None:
        raise ValueError(f"run {run_id} not found")
    project = db.get_project(run["project_id"]) or {}
    decision = db.get_decision(run_id) or {
        "decision": "PENDING",
        "reasons": [f"Run status is '{run['status']}'; no decision yet."],
        "triggered_rules": [], "warnings": [], "finding_ids": [],
    }
    findings = db.get_findings(run_id)
    planned = db.load_planned_tests(run_id, is_run=True)
    cov = coverage_mod.compute_coverage(findings, planned)
    prev = run.get("previous_run_id")
    diff_data = (diff_mod.diff(db.get_findings(prev), findings)
                 if prev else None)

    ai_ctx = {"decision": decision, "coverage": cov, "diff": diff_data,
              "findings": [{"id": f.id, "status": f.status,
                            "severity": f.severity, "endpoint": f.endpoint}
                           for f in findings]}
    ai_summary, ai_generated = _executive_summary(ai_ctx)

    decision_value = decision.get("decision", "PENDING")
    coverage_rows = []
    for cid, entry in cov.items():
        status = (entry or {}).get("status", "not_tested")
        coverage_rows.append({
            "id": cid,
            "name": (entry or {}).get("name", cid),
            "tests": ", ".join((entry or {}).get("tests") or []) or "-",
            "status": status,
            "status_class": status.replace("_", "__"),
            "finding_ids": ", ".join((entry or {}).get("finding_ids") or []) or "-",
            "reason": (entry or {}).get("reason", ""),
        })

    findings_ctx = [{
        "id": f.id, "severity": f.severity, "status": f.status,
        "status_class": f.status.replace("_", "__"),
        "endpoint": f.endpoint, "title": f.title, "control": f.control,
        "test_id": f.test_id, "remediation": f.remediation,
        "ai_explanation": f.ai_explanation,
        "request_excerpt": _excerpt(f.request),
        "response_excerpt": _excerpt(f.response),
    } for f in findings]

    return {
        "run_id": run_id,
        "previous_run_id": prev,
        "project_name": project.get("name", "unknown"),
        "base_url": project.get("base_url", "unknown"),
        "spec_paths": project.get("documented_endpoints", 0),
        "generated": run.get("created_at", ""),
        "decision": decision_value,
        "decision_class": ("go" if decision_value == "GO"
                           else "nogo" if decision_value == "NO-GO"
                           else "pending"),
        "reasons": decision.get("reasons") or [],
        "warnings": decision.get("warnings") or [],
        "ai_summary": ai_summary,
        "ai_summary_ai": ai_generated,
        "coverage_rows": coverage_rows,
        "findings": findings_ctx,
        "diff": diff_data,
        "has_ai": ai_generated or any(f.ai_explanation for f in findings),
    }


def render_report(run_id: int, fmt: str = "html") -> Any:
    """Render the report as HTML (str) or PDF (bytes).

    fmt='pdf' requires weasyprint; a clear RuntimeError is raised when it
    is not installed so callers can fall back to HTML.
    """
    html = Environment(autoescape=True).from_string(_TEMPLATE).render(
        **_gather(run_id))
    if fmt == "html":
        return html
    if fmt == "pdf":
        try:
            from weasyprint import HTML  # optional dependency
        except ImportError as exc:
            raise RuntimeError(
                "PDF output requires weasyprint (pip install weasyprint); "
                "use fmt=html as a fallback") from exc
        return HTML(string=html).write_pdf()
    raise ValueError("fmt must be 'html' or 'pdf'")
