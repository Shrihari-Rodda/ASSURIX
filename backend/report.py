"""HTML/PDF VAPT report rendering for Assurix.

The HTML report is one self-contained Jinja2 template with printable CSS.
The PDF report is generated as a proper multi-page A4 document (cover,
contents, executive summary, scope/methodology, coverage, detailed findings
with evidence, remediation, retest comparison, decision rationale,
limitations and appendices). The executive summary uses
ai.explain.executive_summary when available (labelled "AI-generated"),
otherwise a deterministic template sentence. All evidence in the report is
masked and truncated; everything is escaped before rendering.
"""

import io
import json
from collections import Counter
from typing import Any
from xml.sax.saxutils import escape as xml_escape

from jinja2 import Environment

from backend import attack_paths as attack_paths_mod
from backend import coverage as coverage_mod
from backend import db, diff as diff_mod

_EXCERPT_CHARS = 1200  # per evidence excerpt inside the report
_SEVERITY_ORDER = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3, "Info": 4}
_STATUS_ORDER = {"failed": 0, "error": 1, "passed": 2, "not_tested": 3,
                 "not_applicable": 4}

_TEMPLATE = """<!doctype html>
<html><head><meta charset="utf-8">
<title>Assurix Report - Run {{ run_id }}</title>
<style>
 @page { size: A4; margin: 18mm 16mm 20mm 16mm;
   @bottom-center { content: "ASSURIX VAPT Report - Run {{ run_id }} - Page " counter(page) " of " counter(pages); font-size: 9px; color: #6b7280; } }
 body{font-family:'Segoe UI',Arial,sans-serif;color:#111827;font-size:13px;line-height:1.45}
 h1{font-size:24px;margin:0 0 6px} h2{font-size:17px;margin-top:26px;border-bottom:2px solid #e5e7eb;padding-bottom:4px;page-break-after:avoid}
 h3{font-size:14px;margin:14px 0 6px;page-break-after:avoid}
 .meta{color:#6b7280;font-size:12px}
 .cover{padding:28px 0 18px;border-bottom:3px solid #111827;margin-bottom:18px}
 .banner{padding:14px 18px;border-radius:8px;color:#fff;font-size:18px;font-weight:700;margin:16px 0}
 .go{background:#16a34a}.nogo{background:#dc2626}.pending{background:#6b7280}
 table{border-collapse:collapse;width:100%;margin:10px 0;page-break-inside:auto}
 tr{page-break-inside:avoid;page-break-after:auto}
 th,td{border:1px solid #e5e7eb;padding:6px 8px;text-align:left;vertical-align:top;font-size:11.5px}
 th{background:#f3f4f6}
 .chip{display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:600;color:#fff}
 .passed{background:#16a34a}.failed{background:#dc2626}.partial{background:#d97706}
 .not__tested{background:#6b7280}.not__applicable{background:#94a3b8}.error{background:#dc2626}
 .sev-Critical{background:#7f1d1d}.sev-High{background:#dc2626}.sev-Medium{background:#d97706}
 .sev-Low{background:#2563eb}.sev-Info{background:#6b7280}
 pre{background:#0f172a;color:#e2e8f0;padding:8px;border-radius:6px;font-size:10.5px;
     overflow:auto;white-space:pre-wrap;word-break:break-word}
 .finding{border:1px solid #e5e7eb;border-radius:8px;padding:12px;margin:12px 0;page-break-inside:avoid}
 .ai{background:#fef9c3;border-left:4px solid #d97706;padding:6px 10px;margin:6px 0;font-size:12px}
 ul{margin:6px 0} .muted{color:#6b7280;font-size:12px}
 .page-break{page-break-before:always}
</style></head>
<body>
<div class="cover">
<h1>Assurix - VAPT &amp; Release Decision Report</h1>
<div class="meta">Run #{{ run_id }} | Project: {{ project_name }} | Target: {{ base_url }}
 | Generated: {{ generated }}{% if previous_run_id %} | Retest of run #{{ previous_run_id }}{% endif %}</div>
<div class="banner {{ decision_class }}">{{ decision }} - release decision: {{ decision }}</div>
<table>
<tr><th>Tests executed</th><th>Passed</th><th>Failed</th><th>Error</th><th>Failed High/Critical</th></tr>
<tr><td>{{ status_counts.get('passed',0)+status_counts.get('failed',0)+status_counts.get('error',0) }}</td>
<td>{{ status_counts.get('passed',0) }}</td><td>{{ status_counts.get('failed',0) }}</td>
<td>{{ status_counts.get('error',0) }}</td><td>{{ severity_counts.get('Critical',0)+severity_counts.get('High',0) }}</td></tr>
</table>
</div>

<h2>Contents</h2>
<ul>
<li>Executive summary</li><li>Scope &amp; methodology</li><li>Severity summary</li>
<li>OWASP coverage matrix</li><li>Detailed findings and evidence</li>
<li>Attack path analysis</li><li>Remediation roadmap</li><li>Retest comparison</li><li>Decision rationale</li>
<li>Scope &amp; limitations</li><li>Appendices: planned tests, endpoint inventory, glossary</li>
</ul>

<h2>Executive summary
 {% if ai_summary_ai %}<span class="chip sev-Info">AI-generated</span>
 {% else %}<span class="muted">(deterministic)</span>{% endif %}</h2>
<p>{{ ai_summary }}</p>
<ul>{% for r in reasons %}<li>{{ r }}</li>{% endfor %}</ul>
{% if warnings %}<p><b>Warnings:</b></p>
<ul>{% for w in warnings %}<li>{{ w }}</li>{% endfor %}</ul>{% endif %}

<h2>Scope &amp; methodology</h2>
<ul>
<li>Target: {{ base_url }}. Only authorised, allowlisted targets are tested.</li>
<li>Documented endpoints in scope: {{ spec_paths }}. Tests are non-destructive and bounded.</li>
<li>Detection is deterministic and template-based. AI may propose tests or explanations, but it never changes a status, severity or release decision.</li>
<li>Evidence is masked before storage and truncated in this report. Secrets, tokens, cookies and authorization headers are not printed.</li>
</ul>

<h2>Security posture</h2>
<table><tr><th>Severity</th><th>Failed findings</th><th>Distribution</th></tr>
{% for row in severity_chart %}<tr><td><span class="chip sev-{{ row.severity }}">{{ row.severity }}</span></td><td>{{ row.count }}</td><td><div style="background:#e5e7eb;height:12px;border-radius:6px"><div style="height:12px;border-radius:6px;width:{{ row.percent }}%;background:{% if row.severity in ['Critical','High'] %}#dc2626{% elif row.severity == 'Medium' %}#d97706{% elif row.severity == 'Low' %}#2563eb{% else %}#6b7280{% endif %}"></div></div></td></tr>{% endfor %}
</table>
<p class="muted">Attack paths generated from failed findings: {{ attack_paths.summary.total_paths }} (highest risk {{ attack_paths.summary.highest_risk }}).</p>

<h2 class="page-break">OWASP coverage matrix (20 controls)</h2>
<table>
<tr><th>Control</th><th>Name</th><th>Tests</th><th>Status</th><th>Findings</th><th>Reason</th></tr>
{% for c in coverage_rows %}
<tr><td><b>{{ c.id }}</b></td><td>{{ c.name }}</td><td>{{ c.tests }}</td>
<td><span class="chip {{ c.status_class }}">{{ c.status }}</span></td>
<td>{{ c.finding_ids }}</td><td>{{ c.reason }}</td></tr>
{% endfor %}
</table>

<h2 class="page-break">Detailed findings and evidence ({{ findings|length }})</h2>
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
 <p><b>Confidence:</b> {{ f.confidence }} | <b>Technical note:</b> {{ f.message }}</p>
 {% if f.ai_explanation %}<div class="ai">AI-generated explanation: {{ f.ai_explanation }}</div>{% endif %}
 <div class="muted">Evidence (masked, truncated):</div>
 <pre>Request: {{ f.request_excerpt }}</pre>
 <pre>Response: {{ f.response_excerpt }}</pre>
 <pre>Template evidence: {{ f.evidence_excerpt }}</pre>
</div>
{% else %}<p class="muted">No findings recorded.</p>{% endfor %}

<h2 class="page-break">Attack path analysis</h2>
<p>{{ attack_paths.summary.note }}</p>
{% if attack_paths.paths %}
{% for path in attack_paths.paths %}
<div class="finding">
 <b>{{ path.name }}</b> <span class="chip sev-{{ path.risk_level }}">{{ path.risk_level }} {{ path.risk_score }}/100</span>
 <span class="muted">{{ path.status }} | likelihood {{ path.likelihood }} | confidence {{ path.confidence }}</span>
 <p><b>Starting point:</b> {{ path.starting_point }} | <b>Endpoints:</b> {{ path.endpoints|join(', ') }} | <b>Findings:</b> {{ path.finding_ids|join(', ') }}</p>
 <p><b>Sequence:</b> {{ path.steps|join(' → ') }}</p>
 <p><b>Preconditions:</b> {{ path.preconditions|join(' ') }}</p>
 <p><b>Evidence:</b> {{ path.evidence|join(' ') }}</p>
 <p><b>Impact:</b> {{ path.impact }}</p>
 <p><b>Risk reasoning:</b> {{ path.risk_reasoning|join(' ') }}</p>
 <p><b>Validation:</b> {{ path.validation_note }}</p>
 <p><b>Remediation:</b> {{ path.remediation }}</p>
</div>
{% endfor %}
{% else %}<p>No supported attack paths were generated from this run.</p>{% endif %}

<h2>Remediation roadmap</h2>
{% for group, label in [('immediate','Immediate fixes'),('short_term','Short-term fixes'),('long_term','Long-term improvements')] %}
<h3>{{ label }}</h3>
{% if roadmap[group] %}<table><tr><th>Finding</th><th>Severity</th><th>Endpoint</th><th>Action</th></tr>
{% for f in roadmap[group] %}<tr><td>{{ f.id }}</td><td>{{ f.severity }}</td><td>{{ f.endpoint }}</td><td>{{ f.remediation }}</td></tr>{% endfor %}</table>
{% else %}<p class="muted">No items in this horizon.</p>{% endif %}
{% endfor %}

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

<h2>Decision rationale</h2>
<ul>{% for r in reasons %}<li>{{ r }}</li>{% endfor %}</ul>
{% if triggered_rules %}<h3>Triggered rules</h3><ul>{% for r in triggered_rules %}<li>{{ r }}</li>{% endfor %}</ul>{% endif %}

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

<h2>Appendix A: planned tests</h2>
<table><tr><th>Template</th><th>Endpoint</th><th>OWASP</th><th>Source</th><th>Reason</th></tr>
{% for t in planned_tests %}<tr><td>{{ t.template }}</td><td>{{ t.endpoint }}</td><td>{{ t.owasp }}</td><td>{{ t.source }}</td><td>{{ t.reason }}</td></tr>{% endfor %}
</table>
<h2>Appendix B: tested endpoint inventory</h2>
<table><tr><th>Endpoint</th><th>Auth in spec</th><th>Findings</th><th>Risk note</th></tr>
{% for e in endpoint_inventory %}<tr><td>{{ e.endpoint }}</td><td>{{ e.auth }}</td><td>{{ e.findings }}</td><td>{{ e.risk }}</td></tr>{% endfor %}
</table>
<h2>Appendix C: glossary and disclaimer</h2>
<ul>
<li><b>BOLA:</b> Broken Object Level Authorization.</li>
<li><b>BFLA:</b> Broken Function Level Authorization.</li>
<li><b>Confirmed components:</b> individual weaknesses verified by stored evidence.</li>
<li><b>Potential path:</b> a plausible sequence built from confirmed components; not a claim that a full exploit chain was executed.</li>
</ul>
<p class="muted">Disclaimer: This report is a point-in-time assessment of the tested build and authorised scope. It is not a certification and does not guarantee that the application is free from vulnerabilities.</p>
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


def _rule_text(rule: Any) -> str:
    if isinstance(rule, dict):
        label = rule.get("rule") or rule.get("id") or rule.get("name") or "rule"
        message = rule.get("message") or rule.get("description") or rule.get("reason") or ""
        finding_ids = rule.get("finding_ids") or rule.get("findingIds") or []
        suffix = f" (findings: {', '.join(map(str, finding_ids))})" if finding_ids else ""
        return f"{label}: {message}{suffix}".strip()
    return str(rule)


def _gather(run_id: int) -> dict:
    """Collect everything the report needs; raise ValueError if no run."""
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
        "message": f.message,
        "confidence": "high" if f.status == "failed" else "medium" if f.status == "passed" else "low",
        "ai_explanation": f.ai_explanation,
        "request_excerpt": _excerpt(f.request),
        "response_excerpt": _excerpt(f.response),
        "evidence_excerpt": _excerpt(f.evidence),
    } for f in findings]
    findings_ctx.sort(key=lambda f: (_STATUS_ORDER.get(f["status"], 99),
                                     _SEVERITY_ORDER.get(f["severity"], 99),
                                     f["id"]))
    failed_findings = [f for f in findings_ctx if f["status"] == "failed"]
    status_counts = Counter(f["status"] for f in findings_ctx)
    severity_counts = Counter(f["severity"] for f in failed_findings)

    planned_tests = [{
        "endpoint": getattr(t, "endpoint", ""),
        "owasp": getattr(t, "owasp", ""),
        "template": getattr(t, "template", ""),
        "reason": getattr(t, "reason", ""),
        "source": getattr(t, "source", ""),
    } for t in planned]

    attack_paths = attack_paths_mod.build_attack_paths(run_id, findings, planned, project)
    db.save_attack_paths(run_id, attack_paths)

    spec = db.load_spec(run["project_id"])
    endpoint_inventory = []
    findings_by_endpoint: dict[str, list[str]] = {}
    for f in findings:
        findings_by_endpoint.setdefault(f.endpoint, []).append(f.id)
    for path, operations in sorted((spec.get("paths") or {}).items()):
        if not isinstance(operations, dict):
            continue
        for method in ("get", "post", "put", "patch", "delete"):
            if method not in operations:
                continue
            endpoint = f"{method.upper()} {path}"
            linked = findings_by_endpoint.get(endpoint, [])
            endpoint_inventory.append({
                "endpoint": endpoint,
                "auth": "declared" if (operations.get(method) or {}).get("security") else "not declared in spec",
                "findings": ", ".join(linked) or "-",
                "risk": "failed finding" if any(f.id in linked and f.status == "failed" for f in findings) else "no failed finding",
            })
    if not endpoint_inventory:
        for endpoint in sorted(findings_by_endpoint):
            endpoint_inventory.append({"endpoint": endpoint, "auth": "observed", "findings": ", ".join(findings_by_endpoint[endpoint]), "risk": "see findings"})

    max_sev = max(severity_counts.values(), default=0)
    severity_chart = [{
        "severity": sev,
        "count": severity_counts.get(sev, 0),
        "percent": round((severity_counts.get(sev, 0) / max_sev * 100) if max_sev else 0),
    } for sev in ("Critical", "High", "Medium", "Low", "Info")]

    roadmap = {
        "immediate": [f for f in failed_findings if f["severity"] in {"Critical", "High"}],
        "short_term": [f for f in failed_findings if f["severity"] == "Medium"],
        "long_term": [f for f in failed_findings if f["severity"] in {"Low", "Info"}],
    }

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
        "triggered_rules": [_rule_text(r) for r in decision.get("triggered_rules") or []],
        "ai_summary": ai_summary,
        "ai_summary_ai": ai_generated,
        "coverage_rows": coverage_rows,
        "findings": findings_ctx,
        "failed_findings": failed_findings,
        "status_counts": dict(status_counts),
        "severity_counts": dict(severity_counts),
        "planned_tests": planned_tests,
        "attack_paths": attack_paths,
        "endpoint_inventory": endpoint_inventory,
        "severity_chart": severity_chart,
        "roadmap": roadmap,
        "diff": diff_data,
        "has_ai": ai_generated or any(f.ai_explanation for f in findings),
    }


def _render_pdf_reportlab(ctx: dict) -> bytes:
    """Render a proper multi-page A4 PDF with ReportLab Platypus."""
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_LEFT
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import (PageBreak, Paragraph, SimpleDocTemplate,
                                    Spacer, Table, TableStyle, XPreformatted)

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer, pagesize=A4, rightMargin=16 * mm, leftMargin=16 * mm,
        topMargin=16 * mm, bottomMargin=18 * mm,
        title=f"ASSURIX VAPT Report - Run {ctx['run_id']}",
        author="ASSURIX")

    styles = getSampleStyleSheet()
    s_title = ParagraphStyle("AssurixTitle", parent=styles["Title"], fontSize=24,
                             leading=29, textColor=colors.HexColor("#0f172a"),
                             alignment=TA_LEFT, spaceAfter=6)
    s_h1 = ParagraphStyle("AssurixH1", parent=styles["Heading1"], fontSize=16,
                          leading=20, textColor=colors.HexColor("#0f172a"),
                          spaceBefore=14, spaceAfter=7, keepWithNext=True)
    s_h2 = ParagraphStyle("AssurixH2", parent=styles["Heading2"], fontSize=12.5,
                          leading=16, textColor=colors.HexColor("#1e293b"),
                          spaceBefore=10, spaceAfter=5, keepWithNext=True)
    s_body = ParagraphStyle("AssurixBody", parent=styles["BodyText"], fontSize=9.5,
                            leading=13.5, textColor=colors.HexColor("#111827"),
                            spaceAfter=5)
    s_small = ParagraphStyle("AssurixSmall", parent=s_body, fontSize=8.5,
                             leading=11.5, textColor=colors.HexColor("#475569"))
    s_cell = ParagraphStyle("AssurixCell", parent=s_body, fontSize=7.8,
                            leading=10, spaceAfter=0)
    s_cell_small = ParagraphStyle("AssurixCellSmall", parent=s_cell, fontSize=7.2,
                                  leading=9)
    s_mono = ParagraphStyle("AssurixMono", parent=styles["Code"], fontName="Courier",
                            fontSize=7, leading=9, textColor=colors.HexColor("#e2e8f0"),
                            backColor=colors.HexColor("#0f172a"), borderPadding=(5, 5, 5),
                            spaceAfter=6)

    def p(text: Any, style=s_body) -> Paragraph:
        return Paragraph(xml_escape("" if text is None else str(text)), style)

    def cell(text: Any, small: bool = False) -> Paragraph:
        return p(text, s_cell_small if small else s_cell)

    def table(data: list[list[Any]], widths: list[float], header: bool = True) -> Table:
        t = Table(data, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT")
        style = [
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]
        if header:
            style += [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e2e8f0")),
                      ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#0f172a"))]
        t.setStyle(TableStyle(style))
        return t

    def footer(canvas, doc_obj) -> None:
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(colors.HexColor("#64748b"))
        canvas.drawString(16 * mm, 10 * mm,
                          f"ASSURIX VAPT Report | Run #{ctx['run_id']} | {ctx['project_name']}")
        canvas.drawRightString(A4[0] - 16 * mm, 10 * mm, f"Page {doc_obj.page}")
        canvas.restoreState()

    status_counts = ctx["status_counts"]
    severity_counts = ctx["severity_counts"]
    executed = sum(status_counts.get(k, 0) for k in ("passed", "failed", "error"))
    decision_color = {"GO": "#16a34a", "NO-GO": "#dc2626"}.get(ctx["decision"], "#64748b")

    story: list[Any] = []
    story.append(p("ASSURIX", ParagraphStyle("Brand", parent=s_body, fontSize=13,
                                             leading=16, textColor=colors.HexColor("#0f766e"))))
    story.append(p("VAPT & Release Decision Report", s_title))
    story.append(p(f"Run #{ctx['run_id']} | Project: {ctx['project_name']} | Target: {ctx['base_url']}", s_small))
    story.append(p(f"Generated: {ctx['generated']}" + (f" | Retest of run #{ctx['previous_run_id']}" if ctx["previous_run_id"] else ""), s_small))
    story.append(Spacer(1, 6 * mm))
    banner = Table([[p(f"Release decision: {ctx['decision']}", ParagraphStyle(
        "Banner", parent=s_body, fontSize=15, leading=18, textColor=colors.white))]],
        colWidths=[178 * mm])
    banner.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(decision_color)),
                                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                                ("TOPPADDING", (0, 0), (-1, -1), 8),
                                ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]))
    story.append(banner)
    story.append(Spacer(1, 5 * mm))
    story.append(table([
        [cell("Tests executed"), cell("Passed"), cell("Failed"), cell("Error"), cell("Critical/High failed")],
        [cell(executed), cell(status_counts.get("passed", 0)), cell(status_counts.get("failed", 0)),
         cell(status_counts.get("error", 0)), cell(severity_counts.get("Critical", 0) + severity_counts.get("High", 0))],
    ], [35 * mm, 35 * mm, 35 * mm, 35 * mm, 38 * mm]))
    story.append(Spacer(1, 5 * mm))
    story.append(p("This report is a point-in-time release assurance record generated from stored, evidence-backed findings. It does not certify full OWASP compliance or guarantee freedom from vulnerabilities.", s_small))
    story.append(PageBreak())

    story.append(p("Contents", s_h1))
    for item in ["1. Executive summary", "2. Scope and methodology", "3. Security posture",
                 "4. OWASP coverage matrix", "5. Detailed findings and evidence",
                 "6. Attack path analysis", "7. Remediation roadmap", "8. Retest comparison",
                 "9. Decision rationale", "10. Limitations", "Appendix A. Planned tests",
                 "Appendix B. Tested endpoint inventory", "Appendix C. Glossary and disclaimer"]:
        story.append(p(item, s_body))

    story.append(p("1. Executive summary", s_h1))
    story.append(p(("AI-generated summary: " if ctx["ai_summary_ai"] else "Deterministic summary: ") + ctx["ai_summary"]))
    for reason in ctx["reasons"]:
        story.append(p(f"- {reason}"))
    for warning in ctx["warnings"]:
        story.append(p(f"Warning: {warning}"))

    story.append(p("2. Scope and methodology", s_h1))
    story.append(table([
        [cell("Item"), cell("Detail")],
        [cell("Project"), cell(ctx["project_name"])],
        [cell("Target"), cell(ctx["base_url"])],
        [cell("Documented endpoints"), cell(ctx["spec_paths"])],
        [cell("Testing mode"), cell("Automated black-box, non-destructive, bounded checks against an authorised target")],
        [cell("Detection model"), cell("Deterministic templates verify vulnerabilities; AI may propose tests/explanations but never decides status, severity or release outcome")],
        [cell("Evidence"), cell("Masked request/response excerpts stored per finding; secrets and authorization material are redacted")],
    ], [42 * mm, 136 * mm]))

    story.append(p("3. Security posture", s_h1))
    chart_rows = [[cell("Severity"), cell("Failed findings"), cell("Distribution")]]
    for row in ctx["severity_chart"]:
        bar_width = max(2, int(row["percent"] * 0.9)) if row["count"] else 0
        bar = Table([[""]], colWidths=[bar_width * mm], rowHeights=[4 * mm])
        bar_color = {"Critical": "#7f1d1d", "High": "#dc2626", "Medium": "#d97706", "Low": "#2563eb", "Info": "#6b7280"}[row["severity"]]
        bar.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(bar_color))]))
        chart_rows.append([cell(row["severity"]), cell(row["count"]), bar])
    story.append(table(chart_rows, [32 * mm, 34 * mm, 112 * mm]))
    story.append(p(f"Attack paths generated from failed findings: {ctx['attack_paths']['summary']['total_paths']} (highest risk {ctx['attack_paths']['summary']['highest_risk']})."))
    story.append(p("Findings summary", s_h2))
    summary_rows = [[cell("ID"), cell("Severity"), cell("Status"), cell("Endpoint"), cell("Title")]]
    for f in ctx["findings"]:
        summary_rows.append([cell(f["id"]), cell(f["severity"]), cell(f["status"]),
                             cell(f["endpoint"], True), cell(f["title"], True)])
    story.append(table(summary_rows, [18 * mm, 22 * mm, 20 * mm, 52 * mm, 66 * mm]))

    story.append(PageBreak())
    story.append(p("4. OWASP coverage matrix", s_h1))
    coverage_rows = [[cell("Control"), cell("Name"), cell("Tests"), cell("Status"), cell("Findings"), cell("Reason")]]
    for c in ctx["coverage_rows"]:
        coverage_rows.append([cell(c["id"]), cell(c["name"], True), cell(c["tests"], True),
                              cell(c["status"]), cell(c["finding_ids"], True), cell(c["reason"], True)])
    story.append(table(coverage_rows, [18 * mm, 42 * mm, 34 * mm, 24 * mm, 28 * mm, 32 * mm]))

    story.append(PageBreak())
    story.append(p("5. Detailed findings and evidence", s_h1))
    if not ctx["findings"]:
        story.append(p("No findings were recorded for this run."))
    for f in ctx["findings"]:
        story.append(p(f"{f['id']} - {f['title']}", s_h2))
        story.append(table([
            [cell("Severity"), cell(f["severity"]), cell("Status"), cell(f["status"])],
            [cell("Endpoint"), cell(f["endpoint"], True), cell("Control / test"), cell(f"{f['control']} via {f['test_id']}")],
        ], [28 * mm, 61 * mm, 28 * mm, 61 * mm], header=False))
        label = "Remediation" if f["status"] == "failed" else "Verdict / note"
        story.append(p(f"Confidence: {f['confidence']} | Technical note: {f['message']}"))
        story.append(p(f"{label}: {f['remediation']}"))
        if f["ai_explanation"]:
            story.append(p(f"AI-generated explanation: {f['ai_explanation']}"))
        story.append(p("Request evidence (masked, truncated)", s_small))
        story.append(XPreformatted(xml_escape(f["request_excerpt"]), s_mono))
        story.append(p("Response evidence (masked, truncated)", s_small))
        story.append(XPreformatted(xml_escape(f["response_excerpt"]), s_mono))
        story.append(p("Template evidence (masked, truncated)", s_small))
        story.append(XPreformatted(xml_escape(f["evidence_excerpt"]), s_mono))
        story.append(Spacer(1, 3 * mm))

    story.append(PageBreak())
    story.append(p("6. Attack path analysis", s_h1))
    story.append(p(ctx["attack_paths"]["summary"]["note"]))
    if ctx["attack_paths"]["paths"]:
        for path in ctx["attack_paths"]["paths"]:
            story.append(p(f"{path['name']} - {path['risk_level']} {path['risk_score']}/100", s_h2))
            story.append(table([
                [cell("Status"), cell(path["status"]), cell("Likelihood / confidence"), cell(f"{path['likelihood']} / {path['confidence']}")],
                [cell("Starting point"), cell(path["starting_point"], True), cell("Endpoints"), cell(", ".join(path["endpoints"]), True)],
                [cell("Findings"), cell(", ".join(path["finding_ids"]), True), cell("Preconditions"), cell(" ".join(path["preconditions"]), True)],
            ], [30 * mm, 59 * mm, 36 * mm, 53 * mm], header=False))
            story.append(p("Sequence: " + " -> ".join(path["steps"])))
            story.append(p("Evidence: " + " ".join(path["evidence"])))
            story.append(p("Impact: " + path["impact"]))
            story.append(p("Risk reasoning: " + " ".join(path["risk_reasoning"])))
            story.append(p("Validation: " + path["validation_note"]))
            story.append(p("Remediation: " + path["remediation"]))
    else:
        story.append(p("No supported attack paths were generated from this run."))

    story.append(p("7. Remediation roadmap", s_h1))
    for group, label in (("immediate", "Immediate fixes"), ("short_term", "Short-term fixes"), ("long_term", "Long-term improvements")):
        story.append(p(label, s_h2))
        items = ctx["roadmap"][group]
        if items:
            rows = [[cell("Finding"), cell("Severity"), cell("Endpoint"), cell("Required action")]]
            for f in items:
                rows.append([cell(f["id"]), cell(f["severity"]), cell(f["endpoint"], True), cell(f["remediation"], True)])
            story.append(table(rows, [20 * mm, 22 * mm, 48 * mm, 88 * mm]))
        else:
            story.append(p("No items in this horizon."))

    story.append(p("8. Retest comparison", s_h1))
    diff = ctx["diff"]
    if diff:
        summary = diff.get("summary") or {}
        story.append(table([
            [cell("Fixed"), cell("Still open"), cell("New")],
            [cell(summary.get("fixed", 0)), cell(summary.get("still_open", 0)), cell(summary.get("new", 0))],
        ], [59 * mm, 59 * mm, 60 * mm]))
        for key, label in (("fixed", "Fixed"), ("still_open", "Still open"), ("new", "New")):
            values = diff.get(key) or []
            if values:
                story.append(p(f"{label}: {', '.join(map(str, values))}"))
    else:
        story.append(p("This run is not linked to a previous run, so no retest comparison is available."))

    story.append(p("9. Decision rationale", s_h1))
    story.append(p(f"Decision: {ctx['decision']}"))
    for reason in ctx["reasons"]:
        story.append(p(f"- {reason}"))
    if ctx["triggered_rules"]:
        story.append(p("Triggered rules", s_h2))
        for rule in ctx["triggered_rules"]:
            story.append(p(f"- {rule}"))
    for warning in ctx["warnings"]:
        story.append(p(f"Warning: {warning}"))

    story.append(p("10. Limitations", s_h1))
    for text in [
        "Automated black-box testing cannot verify every OWASP control. Controls marked not_tested or not_applicable are not proof of compliance.",
        "A08, A09 and API10 require design, logging, integrity or third-party review beyond black-box probes and are reported honestly as not applicable or not tested where relevant.",
        "Errored tests do not verify their mapped controls. A release decision should be read together with coverage and error counts.",
        "This report describes the tested build and target state at scan time. It is not a certification and does not guarantee security.",
    ]:
        story.append(p(f"- {text}"))

    story.append(PageBreak())
    story.append(p("Appendix A. Planned tests", s_h1))
    planned_rows = [[cell("Template"), cell("Endpoint"), cell("OWASP"), cell("Source"), cell("Reason")]]
    for t in ctx["planned_tests"]:
        planned_rows.append([cell(t["template"], True), cell(t["endpoint"], True), cell(t["owasp"]),
                             cell(t["source"]), cell(t["reason"], True)])
    story.append(table(planned_rows, [34 * mm, 48 * mm, 18 * mm, 22 * mm, 56 * mm]))

    story.append(p("Appendix B. Tested endpoint inventory", s_h1))
    inv_rows = [[cell("Endpoint"), cell("Auth in spec"), cell("Findings"), cell("Risk note")]]
    for e in ctx["endpoint_inventory"]:
        inv_rows.append([cell(e["endpoint"], True), cell(e["auth"], True), cell(e["findings"], True), cell(e["risk"], True)])
    story.append(table(inv_rows, [62 * mm, 36 * mm, 36 * mm, 44 * mm]))

    story.append(p("Appendix C. Glossary and disclaimer", s_h1))
    for text in [
        "BOLA: Broken Object Level Authorization.",
        "BFLA: Broken Function Level Authorization.",
        "Confirmed components: individual weaknesses verified by stored evidence.",
        "Potential path: a plausible sequence built from confirmed components; not a claim that a full exploit chain was executed.",
        "Disclaimer: This report is a point-in-time assessment of the tested build and authorised scope. It is not a certification and does not guarantee that the application is free from vulnerabilities.",
        "Evidence excerpts are masked before storage and truncated for readability. Passwords, bearer tokens, cookies and authorization headers are redacted.",
    ]:
        story.append(p(f"- {text}"))
    story.append(p("Generated by ASSURIX. AI proposes, deterministic tests verify, and rules decide."))

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()


def render_report(run_id: int, fmt: str = "html") -> Any:
    """Render the report as HTML (str) or PDF (bytes).

    PDF uses ReportLab for a proper multi-page A4 report. If ReportLab is
    unavailable, WeasyPrint is tried as a fallback; if neither is installed a
    clear RuntimeError is raised so callers can fall back to HTML.
    """
    ctx = _gather(run_id)
    if fmt == "html":
        return Environment(autoescape=True).from_string(_TEMPLATE).render(**ctx)
    if fmt == "pdf":
        try:
            return _render_pdf_reportlab(ctx)
        except ImportError:
            pass
        try:
            from weasyprint import HTML  # optional fallback dependency
        except ImportError as exc:
            raise RuntimeError(
                "PDF output requires reportlab (pip install reportlab); "
                "use fmt=html as a fallback") from exc
        html = Environment(autoescape=True).from_string(_TEMPLATE).render(**ctx)
        return HTML(string=html).write_pdf()
    raise ValueError("fmt must be 'html' or 'pdf'")
