/**
 * VAPT report assembly (spec item 25). Pure: builds the structured document
 * the report centre previews and exports. Every line comes from stored run
 * data. No AI is involved, so nothing here needs an AI-generated label.
 */
import { MANDATORY_CONTROLS, TEST_BY_ID } from "@/data/catalog";
import { countSeverity, countTests, evidenceAudit } from "./normalize";
import type {
  Comparison,
  CoverageReport,
  Finding,
  PolicyDoc,
  ReportDocument,
  Scan,
  ReleaseDecision,
} from "@/types";

export interface ReportInputs {
  scan: Scan;
  projectName: string | null;
  findings: readonly Finding[];
  coverage: CoverageReport | null;
  decision: ReleaseDecision | null;
  policy: PolicyDoc | null;
  comparison: Comparison | null;
  baselineScan: Scan | null;
  synthetic: boolean;
  /** Who assembled the document, e.g. "ASSURIX web client". */
  assembler: string;
}

const word = (result: ReleaseDecision["result"]) => (result === "approved" ? "GO" : "NO-GO");

export function buildReportDocument(input: ReportInputs): ReportDocument {
  const { scan, findings, coverage, decision, policy, comparison, baselineScan } = input;
  const failed = findings.filter((f) => f.status === "failed");
  const passed = findings.filter((f) => f.status === "passed");
  const errored = findings.filter((f) => f.status === "error");
  const sev = countSeverity(findings);
  const tests = countTests(findings);
  const audit = evidenceAudit(findings);
  const notTested = coverage?.categories.filter((c) => c.status === "not_tested") ?? [];
  const mandatory = coverage?.categories.filter((c) => MANDATORY_CONTROLS.includes(c.control)) ?? [];

  const sections: ReportDocument["sections"] = [
    {
      key: "executive_summary",
      title: "01 / Executive summary",
      paragraphs: [
        `Release ${scan.releaseVersion ?? "(unlabelled)"} of ${input.projectName ?? "the project"} was tested by scan ${scan.id} (${scan.profile ?? "unknown"} profile) against ${scan.baseUrl ?? "an unrecorded target"}.`,
        decision
          ? `Release decision: ${word(decision.result)} under ${decision.policyLabel}, decided ${decision.decidedAt}. ${decision.reasons.join(" ")}`
          : "No authoritative release decision exists for this scan at the time this report was assembled.",
        `${tests.executed} tests produced a verdict: ${tests.passed} passed, ${tests.failed} failed, ${tests.errored} errored. Failed findings by severity: ${sev.critical} Critical, ${sev.high} High, ${sev.medium} Medium, ${sev.low} Low.`,
      ],
    },
    {
      key: "scope",
      title: "02 / Authorised scope",
      paragraphs: [
        `Target: ${scan.baseUrl ?? "not recorded"}. Only targets on the backend host allowlist and explicitly authorised by the operator are tested.`,
        `Modules: ${scan.modules.length > 0 ? scan.modules.join(", ") : "not reported"}. Tests are non-destructive and bounded; no data is deleted and no denial-of-service load is generated.`,
        `Test credentials are referenced by name only. Secrets are masked before storage and never appear in this report.`,
      ],
    },
    {
      key: "methodology",
      title: "03 / Methodology",
      paragraphs: [
        "Detection is rule-based and deterministic: a whitelist of non-destructive templates (BOLA object-ID swap, BFLA role swap, missing token, bounded rate-limit burst, mass assignment, injection probe, security headers, undocumented endpoint probe).",
        "AI is assistive only. It proposed endpoint selection from the OpenAPI spec; the plan was validated against the template whitelist and baseline tests always run. AI output cannot change a test status, a severity or the release decision.",
        "Severity comes from a fixed per-template mapping. Every failed result stores masked request/response evidence — no evidence, no finding.",
      ],
    },
    {
      key: "tool_versions",
      title: "04 / Tool versions",
      paragraphs: [
        `Engine: assurix-engine (version not reported by ${input.synthetic ? "the demo service" : "the backend"}).`,
        `Policy: ${policy?.rawJson ? "served by the backend policy endpoint" : "not available"}${policy?.parsed ? ` — block_on ${policy.parsed.blockOn.join(", ") || "(none)"}, require_scan_complete ${policy.parsed.requireScanComplete}, fail_on_errors ${policy.parsed.failOnErrors}` : ""}.`,
      ],
    },
    {
      key: "coverage",
      title: "05 / OWASP coverage",
      paragraphs: [
        coverage?.summary ?? "The coverage matrix was not available when this report was assembled.",
        notTested.length > 0
          ? `Not tested (${notTested.length}): ${notTested.map((c) => `${c.control} ${c.name} — ${c.reason}`).join("; ")}.`
          : "Every control has an executed or not-applicable status.",
        mandatory.length > 0
          ? `Mandatory controls: ${mandatory.map((c) => `${c.control} ${c.status}`).join(", ")}.`
          : "",
      ].filter(Boolean),
    },
    {
      key: "severity",
      title: "06 / Severity summary",
      paragraphs: [
        `Critical ${sev.critical} · High ${sev.high} · Medium ${sev.medium} · Low ${sev.low} · Info ${sev.info}.`,
        `Evidence audit: ${audit.withEvidence} of ${audit.failed} failed findings carry a stored request/response exchange.${audit.withoutEvidence.length > 0 ? ` Missing evidence: ${audit.withoutEvidence.map((f) => f.id).join(", ")}.` : ""}`,
      ],
    },
    {
      key: "findings",
      title: "07 / Detailed findings and evidence",
      paragraphs:
        failed.length > 0
          ? failed.map(
              (f) =>
                `${f.id} [${f.severity}] ${f.title} — ${f.endpoint} (${f.control}${f.controlSecondary ? ` / ${f.controlSecondary}` : ""}; test ${f.testId}). Observed: ${f.observedSummary}. Expected: ${f.expectedBehaviour} Evidence: ev-${f.id}.`,
            )
          : ["No failed findings were recorded in this scan."],
    },
    {
      key: "passed",
      title: "08 / Controls verified (passed tests)",
      paragraphs:
        passed.length > 0
          ? passed.map((f) => `${f.id} ${TEST_BY_ID[f.testId]?.name ?? f.testId} — ${f.endpoint}: ${f.observedSummary}.`)
          : ["No test passed in this scan."],
    },
    {
      key: "remediation",
      title: "09 / Remediation guidance",
      paragraphs:
        failed.length > 0 ? failed.map((f) => `${f.id}: ${f.remediation}`) : ["No remediation is required for failed findings."],
    },
  ];

  if (comparison) {
    const tally = { resolved: 0, persistent: 0, new: 0, reopened: 0, not_retested: 0 };
    for (const e of comparison.findings) tally[e.resolution]++;
    sections.push({
      key: "retest",
      title: "10 / Retest comparison",
      paragraphs: [
        `Scan ${scan.id} is a retest of ${comparison.baselineScanId}${baselineScan ? ` (${baselineScan.releaseVersion ?? "unlabelled"} → ${scan.releaseVersion ?? "unlabelled"})` : ""}.`,
        `Baseline failures: ${tally.resolved} fixed and verified, ${tally.persistent} still open, ${tally.not_retested} not retested. New failures: ${tally.new}. Reopened: ${tally.reopened}.`,
        "A finding is marked fixed only when the same test passed in the candidate run. Its absence from the candidate run is not treated as proof of a fix.",
      ],
    });
  }

  sections.push(
    {
      key: "decision",
      title: `${comparison ? "11" : "10"} / Decision rationale`,
      paragraphs: decision
        ? [
            `Decision: ${word(decision.result)}.`,
            ...(decision.triggeredRules.length > 0
              ? decision.triggeredRules.map((r) => `${r.id} — ${r.description} (findings: ${r.findingIds.join(", ") || "none"}).`)
              : ["No blocking rule was triggered."]),
            ...(decision.warnings.length > 0 ? decision.warnings.map((w) => `Warning: ${w}`) : []),
          ]
        : ["No decision was available when this report was assembled."],
    },
    {
      key: "limitations",
      title: `${comparison ? "12" : "11"} / Limitations`,
      paragraphs: [
        "Black-box release testing cannot verify every OWASP control. Controls outside automated scope are reported as not tested, with reasons, rather than implied to be covered.",
        errored.length > 0
          ? `${errored.length} test(s) errored (${errored.map((f) => f.id).join(", ")}) — the controls they map to are not verified by this scan.`
          : "No test errored in this scan.",
        "This report describes the tested build only. It is not a certification and does not guarantee security.",
      ],
    },
  );

  return {
    scanId: scan.id,
    title: `VAPT report — ${input.projectName ?? "Project"} ${scan.releaseVersion ?? ""} (${scan.id})`,
    generatedAt: new Date().toISOString(),
    sections,
    synthetic: input.synthetic,
    assembler: input.assembler,
  };
}
