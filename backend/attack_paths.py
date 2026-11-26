"""Deterministic attack-path mapping for ASSURIX.

The engine turns stored, evidence-backed findings into attack-path graphs.
It never invents a confirmed vulnerability: every vulnerability node comes
from a failed finding in the run. Multi-step chains are marked as potential
paths with confirmed components when the sequence itself was not executed as
one end-to-end exploit.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from datetime import datetime, timezone
from typing import Any

_SEVERITY_WEIGHT = {"Critical": 90, "High": 70, "Medium": 45, "Low": 25, "Info": 10}
_SEVERITY_RANK = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3, "Info": 4}
_X_BY_KIND = {"entry": 40, "endpoint": 245, "vulnerability": 470, "resource": 700, "impact": 925}


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _get(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    return json.dumps(value, ensure_ascii=False, default=str)


def _response_status(finding: Any) -> int | None:
    response = _get(finding, "response", {}) or {}
    if isinstance(response, dict):
        for key in ("status_code", "status", "statusCode"):
            value = response.get(key)
            if isinstance(value, int):
                return value
            if isinstance(value, str) and value.isdigit():
                return int(value)
    return None


def _endpoint_path(endpoint: str) -> str:
    text = endpoint or ""
    return re.sub(r"^(GET|POST|PUT|PATCH|DELETE)\s+", "", text, flags=re.I).strip() or text


def _entry_for(finding: Any) -> tuple[str, str, str]:
    test_id = str(_get(finding, "test_id", ""))
    if test_id in {"BOLA-001", "BFLA-001", "MASS-001"}:
        return ("low_privilege_user", "Authenticated low-privilege user", "Requires a valid normal user account.")
    if test_id == "RATE-001":
        return ("unauthenticated_attacker", "Unauthenticated attacker", "Requires network access to the login endpoint; no valid account is assumed.")
    return ("unauthenticated_attacker", "Unauthenticated attacker", "Requires network access to the exposed endpoint.")


def _resource_for(finding: Any) -> tuple[str, str]:
    test_id = str(_get(finding, "test_id", ""))
    endpoint = _endpoint_path(str(_get(finding, "endpoint", ""))).lower()
    if test_id == "BOLA-001" or "transaction" in endpoint:
        return ("other_user_transaction", "Another user's transaction data")
    if test_id == "BFLA-001" or "admin" in endpoint:
        return ("admin_directory", "Administrative user/function data")
    if test_id == "MASS-001":
        return ("privileged_profile", "Privileged profile attributes")
    if test_id == "INV-001" or "debug" in endpoint or "config" in endpoint:
        return ("runtime_config", "Runtime configuration metadata")
    if test_id == "INJ-001":
        return ("victim_browser", "Victim browser/session context")
    if test_id == "RATE-001" or "login" in endpoint:
        return ("account_surface", "Account authentication surface")
    if test_id == "HEADERS-001":
        return ("browser_posture", "Browser security posture")
    return ("protected_resource", "Protected API resource")


def _impact_for(finding: Any) -> str:
    test_id = str(_get(finding, "test_id", ""))
    return {
        "BOLA-001": "Exposure of another user's financial transaction information.",
        "BFLA-001": "Unauthorized access to administrative functions or administrative information.",
        "AUTH-001": "Protected API data may be reachable without valid authentication.",
        "RATE-001": "Online password guessing becomes materially easier because attempts are not throttled.",
        "MASS-001": "A normal user may obtain privileged attributes and cross an authorization boundary.",
        "INJ-001": "Unsafe reflection or error leakage can support browser-side attacks or reconnaissance.",
        "HEADERS-001": "Missing browser hardening weakens defence-in-depth around session and content handling.",
        "INV-001": "Undocumented configuration exposure supports reconnaissance and targeted follow-on attacks.",
    }.get(test_id, "Potential unauthorized access or information exposure.")


def _confidence_for(finding: Any) -> str:
    status = _response_status(finding)
    evidence = _get(finding, "evidence", {}) or {}
    if _get(finding, "status") == "failed" and (status == 200 or evidence):
        return "high"
    if _get(finding, "status") == "failed":
        return "medium"
    return "low"


def _risk(findings: list[Any], *, chain: bool = False, privilege_escalation: bool = False) -> tuple[int, str, list[str]]:
    if not findings:
        return 0, "Low", ["No failed findings support an attack path."]
    severities = [str(_get(f, "severity", "Info")) for f in findings]
    score = max(_SEVERITY_WEIGHT.get(s, 10) for s in severities)
    reasoning = [f"Highest component severity is {min(severities, key=lambda s: _SEVERITY_RANK.get(s, 99))}."]
    entries = {_entry_for(f)[0] for f in findings}
    if "unauthenticated_attacker" in entries:
        score += 10
        reasoning.append("At least one component is reachable without a valid account.")
    else:
        score += 4
        reasoning.append("The path starts from a low-privilege authenticated user.")
    resources = {_resource_for(f)[0] for f in findings}
    if resources & {"other_user_transaction", "admin_directory", "privileged_profile", "runtime_config"}:
        score += 8
        reasoning.append("The affected resource is financially, administratively or configurationally sensitive.")
    if privilege_escalation:
        score += 8
        reasoning.append("The scenario crosses a privilege boundary.")
    if any(_confidence_for(f) == "high" for f in findings):
        score += 5
        reasoning.append("Stored response evidence confirms at least one component behaviour.")
    if chain:
        score += 4
        reasoning.append("Multiple confirmed weaknesses combine, but the full sequence remains a potential path unless separately validated.")
    score = max(0, min(100, score))
    level = "Critical" if score >= 85 else "High" if score >= 65 else "Medium" if score >= 40 else "Low"
    return score, level, reasoning


def _node(nodes: dict[str, dict], node_id: str, label: str, kind: str, **extra: Any) -> str:
    if node_id not in nodes:
        nodes[node_id] = {"id": node_id, "label": label, "kind": kind, **extra}
    return node_id


def _edge(edges: dict[str, dict], source: str, target: str, label: str, kind: str, finding_ids: list[str]) -> str:
    edge_id = f"{source}->{target}:{kind}"
    if edge_id not in edges:
        edges[edge_id] = {
            "id": edge_id,
            "source": source,
            "target": target,
            "label": label,
            "kind": kind,
            "path_ids": [],
            "evidence_finding_ids": sorted(set(finding_ids)),
        }
    else:
        edges[edge_id]["evidence_finding_ids"] = sorted(set(edges[edge_id]["evidence_finding_ids"] + finding_ids))
    return edge_id


def _layout(nodes: dict[str, dict]) -> None:
    counters: Counter[str] = Counter()
    for node in nodes.values():
        kind = node["kind"]
        index = counters[kind]
        counters[kind] += 1
        node["x"] = _X_BY_KIND.get(kind, 470)
        node["y"] = 70 + index * 92


def build_attack_paths(run_id: int, findings: list[Any], planned_tests: list[Any] | None = None,
                       project: dict | None = None) -> dict:
    """Build a deterministic attack-path payload for one run."""
    planned_tests = planned_tests or []
    failed = [f for f in findings if _get(f, "status") == "failed"]
    failed.sort(key=lambda f: (_SEVERITY_RANK.get(str(_get(f, "severity", "Info")), 99), str(_get(f, "id", ""))))
    by_test: dict[str, list[Any]] = {}
    for finding in failed:
        by_test.setdefault(str(_get(finding, "test_id", "")), []).append(finding)

    nodes: dict[str, dict] = {}
    edges: dict[str, dict] = {}
    paths: list[dict] = []
    relationships: list[dict] = []

    def add_path(*, path_id: str, name: str, findings_for_path: list[Any], node_ids: list[str],
                 edge_ids: list[str], steps: list[str], status: str,
                 privilege_escalation: bool = False) -> None:
        score, level, reasoning = _risk(findings_for_path, chain=len(findings_for_path) > 1,
                                        privilege_escalation=privilege_escalation)
        finding_ids = [str(_get(f, "id", "")) for f in findings_for_path]
        endpoints = sorted({_endpoint_path(str(_get(f, "endpoint", ""))) for f in findings_for_path})
        preconditions = sorted({_entry_for(f)[2] for f in findings_for_path})
        evidence = [
            f"{_get(f, 'id')}: {_get(f, 'test_id')} on {_get(f, 'endpoint')} returned "
            f"{_response_status(f) or 'stored evidence'} with status {_get(f, 'status')}."
            for f in findings_for_path
        ]
        path = {
            "id": path_id,
            "name": name,
            "status": status,
            "risk_score": score,
            "risk_level": level,
            "likelihood": "high" if score >= 75 else "medium" if score >= 50 else "low",
            "confidence": "high" if any(_confidence_for(f) == "high" for f in findings_for_path) else "medium",
            "starting_point": _entry_for(findings_for_path[0])[1] if findings_for_path else "No supported starting point",
            "node_ids": node_ids,
            "edge_ids": edge_ids,
            "finding_ids": finding_ids,
            "endpoints": endpoints,
            "steps": steps,
            "preconditions": preconditions,
            "evidence": evidence,
            "impact": " ".join(sorted({_impact_for(f) for f in findings_for_path})),
            "remediation": " ".join(sorted({str(_get(f, "remediation", "")) for f in findings_for_path if _get(f, "remediation")})),
            "risk_reasoning": reasoning,
            "validation_note": (
                "Component vulnerabilities are confirmed by stored scan evidence. "
                "The end-to-end sequence is a potential attack path, not a claim that a full exploit chain was executed."
                if status == "potential" else
                "The decisive vulnerability behaviour is confirmed by stored scan evidence; business impact is assessed from the affected resource."
            ),
        }
        paths.append(path)
        for edge_id in edge_ids:
            if edge_id in edges and path_id not in edges[edge_id]["path_ids"]:
                edges[edge_id]["path_ids"].append(path_id)

    # Single-finding paths.
    for finding in failed:
        fid = str(_get(finding, "id", ""))
        test_id = str(_get(finding, "test_id", ""))
        endpoint = _endpoint_path(str(_get(finding, "endpoint", "")))
        entry_id, entry_label, _ = _entry_for(finding)
        resource_id, resource_label = _resource_for(finding)
        entry = _node(nodes, entry_id, entry_label, "entry", detail="Attacker starting point supported by the test preconditions.")
        endpoint_node = _node(nodes, f"endpoint:{endpoint}", endpoint, "endpoint", endpoint=endpoint,
                              detail="API endpoint exercised by the deterministic test.")
        vuln_node = _node(nodes, f"vuln:{fid}", f"{test_id} · {_get(finding, 'title', '')}", "vulnerability",
                          severity=_get(finding, "severity"), endpoint=endpoint, finding_id=fid,
                          detail=str(_get(finding, "message", "") or _get(finding, "title", "")))
        resource_node = _node(nodes, f"resource:{resource_id}", resource_label, "resource", endpoint=endpoint,
                              detail="Sensitive resource or boundary affected by the finding.")
        impact_node = _node(nodes, f"impact:{resource_id}", _impact_for(finding), "impact", endpoint=endpoint,
                            detail="Potential business impact assessed from the affected resource.")
        edge_ids = [
            _edge(edges, entry, endpoint_node, "can reach", "access", [fid]),
            _edge(edges, endpoint_node, vuln_node, "exposes", "exposes", [fid]),
            _edge(edges, vuln_node, resource_node, "enables access to", "enables", [fid]),
            _edge(edges, resource_node, impact_node, "may lead to", "impact", [fid]),
        ]
        add_path(
            path_id=f"path-{fid.lower()}",
            name=f"{test_id} exposure via {endpoint}",
            findings_for_path=[finding],
            node_ids=[entry, endpoint_node, vuln_node, resource_node, impact_node],
            edge_ids=edge_ids,
            steps=[
                f"Start as {_entry_for(finding)[1].lower()}.",
                f"Reach {endpoint}.",
                f"Trigger the confirmed {test_id} behaviour recorded in finding {fid}.",
                f"Access or affect {resource_label.lower()}.",
            ],
            status="confirmed_components",
            privilege_escalation=test_id in {"BFLA-001", "MASS-001"},
        )

    def first(test_id: str) -> Any | None:
        values = by_test.get(test_id) or []
        return values[0] if values else None

    def chain(path_id: str, name: str, chain_findings: list[Any], steps: list[str],
              privilege_escalation: bool = False) -> None:
        clean = [f for f in chain_findings if f is not None]
        if len(clean) < 2:
            return
        node_ids: list[str] = []
        edge_ids: list[str] = []
        previous_vuln: str | None = None
        for finding in clean:
            fid = str(_get(finding, "id", ""))
            endpoint = _endpoint_path(str(_get(finding, "endpoint", "")))
            entry_id, entry_label, _ = _entry_for(finding)
            resource_id, resource_label = _resource_for(finding)
            entry = _node(nodes, entry_id, entry_label, "entry")
            endpoint_node = _node(nodes, f"endpoint:{endpoint}", endpoint, "endpoint", endpoint=endpoint)
            vuln_node = _node(nodes, f"vuln:{fid}", f"{_get(finding, 'test_id')} · {_get(finding, 'title', '')}",
                              "vulnerability", severity=_get(finding, "severity"), endpoint=endpoint, finding_id=fid)
            resource_node = _node(nodes, f"resource:{resource_id}", resource_label, "resource", endpoint=endpoint)
            impact_node = _node(nodes, f"impact:{resource_id}", _impact_for(finding), "impact", endpoint=endpoint)
            for node_id in [entry, endpoint_node, vuln_node, resource_node, impact_node]:
                if node_id not in node_ids:
                    node_ids.append(node_id)
            edge_ids.extend([
                _edge(edges, entry, endpoint_node, "can reach", "access", [fid]),
                _edge(edges, endpoint_node, vuln_node, "exposes", "exposes", [fid]),
                _edge(edges, vuln_node, resource_node, "enables access to", "enables", [fid]),
                _edge(edges, resource_node, impact_node, "may lead to", "impact", [fid]),
            ])
            if previous_vuln:
                edge_ids.append(_edge(edges, previous_vuln, vuln_node, "increases reachability of", "chain", [fid]))
                relationships.append({
                    "id": f"rel-{previous_vuln}-{vuln_node}",
                    "left_finding_id": previous_vuln.replace("vuln:", ""),
                    "right_finding_id": fid,
                    "type": "attack_chain",
                    "reason": "Both weaknesses are confirmed in the same run; together they widen attacker reachability or privilege impact.",
                    "status": "potential_chain_confirmed_components",
                })
            previous_vuln = vuln_node
        add_path(path_id=path_id, name=name, findings_for_path=clean, node_ids=node_ids,
                 edge_ids=sorted(set(edge_ids)), steps=steps, status="potential",
                 privilege_escalation=privilege_escalation)

    chain("path-auth-admin-chain", "Authentication boundary to administrative access",
          [first("AUTH-001"), first("BFLA-001")],
          ["Reach a protected endpoint without valid authentication.",
           "Use the weakened authentication/authorization boundary to reach administrative functionality.",
           "Access administrative information or functions."],
          privilege_escalation=True)
    chain("path-mass-admin-chain", "Mass assignment to privilege escalation",
          [first("MASS-001"), first("BFLA-001")],
          ["Submit privileged profile fields as a normal user.",
           "If privileged attributes are accepted, cross into an administrative trust boundary.",
           "Reach administrative functions or data."],
          privilege_escalation=True)
    chain("path-auth-bola-chain", "Authentication weakness to cross-user data exposure",
          [first("AUTH-001"), first("BOLA-001")],
          ["Reach protected API functionality with weakened authentication controls.",
           "Swap an object identifier to request another user's transaction.",
           "Expose sensitive financial information."])
    chain("path-rate-auth-chain", "Unthrottled login to account attack surface",
          [first("RATE-001"), first("AUTH-001")],
          ["Send repeated login attempts without rate limiting.",
           "Combine the unthrottled authentication surface with protected-endpoint auth weaknesses.",
           "Increase account and protected-data attack feasibility."])
    chain("path-injection-headers-chain", "Injection reflection with weak browser hardening",
          [first("INJ-001"), first("HEADERS-001")],
          ["Reflect an inert marker through the search surface.",
           "Weak browser hardening reduces defence-in-depth around the reflected content.",
           "Increase browser-side attack impact potential."])

    # Same-endpoint relationships are evidence-backed associations, not exploit claims.
    by_endpoint: dict[str, list[Any]] = {}
    for finding in failed:
        by_endpoint.setdefault(_endpoint_path(str(_get(finding, "endpoint", ""))), []).append(finding)
    for endpoint, group in by_endpoint.items():
        if len(group) < 2:
            continue
        for left, right in zip(group, group[1:]):
            relationships.append({
                "id": f"rel-endpoint-{_get(left, 'id')}-{_get(right, 'id')}",
                "left_finding_id": str(_get(left, "id", "")),
                "right_finding_id": str(_get(right, "id", "")),
                "type": "same_endpoint",
                "reason": f"Both findings affect {endpoint}; fixing the endpoint's authorization and validation together reduces combined risk.",
                "status": "confirmed_components",
            })

    _layout(nodes)
    paths.sort(key=lambda p: (-p["risk_score"], p["name"]))
    highest = paths[0]["risk_level"] if paths else "Low"
    return {
        "run_id": run_id,
        "project_id": (project or {}).get("id"),
        "generated_at": _now(),
        "summary": {
            "failed_findings": len(failed),
            "total_paths": len(paths),
            "confirmed_component_paths": sum(1 for p in paths if p["status"] == "confirmed_components"),
            "potential_paths": sum(1 for p in paths if p["status"] == "potential"),
            "highest_risk": highest,
            "note": (
                "Attack paths are generated only from failed findings with stored evidence. "
                "Potential paths have confirmed components but were not executed as one full exploit chain."
            ),
        },
        "nodes": list(nodes.values()),
        "edges": list(edges.values()),
        "paths": paths,
        "relationships": relationships,
        "planned_test_count": len(planned_tests),
    }
