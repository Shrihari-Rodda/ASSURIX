/**
 * Demo mirror of the backend release rule — deterministic and AI-free.
 *
 *   R1  failed finding at a blocking severity          policy.json  block_on
 *   R2  mandatory control failed / partial / not tested  release rule (brief §6)
 *   R3  failed Medium finding on a payment endpoint     release rule (brief §6)
 *   R4  a test errored                                   policy.json  fail_on_errors
 *   R5  not every planned test produced a verdict        policy.json  require_scan_complete
 *
 * ASSUMPTION: policy.json currently holds only block_on / require_scan_
 * complete / fail_on_errors. R2 and R3 come from the written release rule
 * and are applied here as if the engine hard-codes them. "require_scan_
 * complete" is read as "every planned test produced a verdict".
 */
import { CONTROL_BY_ID, MANDATORY_CONTROLS, PAYMENT_PATHS } from "@/data/catalog";
import type { ControlId, CoverageReport, DecisionRule, Finding, ParsedPolicy, ReleaseDecision } from "@/types";

function controlsOf(findings: readonly Finding[]): ControlId[] {
  const set = new Set<ControlId>();
  for (const f of findings) {
    set.add(f.control);
    if (f.controlSecondary) set.add(f.controlSecondary);
  }
  return [...set];
}

const ids = (findings: readonly Finding[]): string[] => findings.map((f) => f.id);

export function applyReleasePolicy(
  findings: readonly Finding[],
  coverage: CoverageReport,
  policy: ParsedPolicy,
  decisionId: string,
  decidedAt: string,
): ReleaseDecision {
  const failed = findings.filter((f) => f.status === "failed");
  const errored = findings.filter((f) => f.status === "error");
  const unverified = findings.filter((f) => f.status === "error" || f.status === "not_tested");

  const rules: DecisionRule[] = [];
  const reasons: string[] = [];

  const blocking = failed.filter((f) => policy.blockOn.includes(f.severity));
  if (blocking.length > 0) {
    rules.push({
      id: "R1",
      description: `Failed finding at a blocking severity (policy.json block_on: ${policy.blockOn.join(", ")})`,
      findingIds: ids(blocking),
      controls: controlsOf(blocking),
    });
    reasons.push(`${blocking.length} failed finding${blocking.length === 1 ? "" : "s"} at a blocking severity: ${ids(blocking).join(", ")}.`);
  }

  const mandatoryNotPassed = MANDATORY_CONTROLS.filter((control) => {
    const status = coverage.categories.find((c) => c.control === control)?.status;
    return status === "failed" || status === "partial" || status === "not_tested";
  });
  if (mandatoryNotPassed.length > 0) {
    const related = failed.filter((f) => mandatoryNotPassed.includes(f.control) || (f.controlSecondary !== null && mandatoryNotPassed.includes(f.controlSecondary)));
    rules.push({
      id: "R2",
      description: `Mandatory control failed or not tested (release rule: ${MANDATORY_CONTROLS.join(", ")})`,
      findingIds: ids(related),
      controls: [...mandatoryNotPassed],
    });
    reasons.push(
      `Mandatory controls not fully verified: ${mandatoryNotPassed
        .map((c) => `${c} ${CONTROL_BY_ID[c].name} (${coverage.categories.find((x) => x.control === c)?.status.replace("_", " ")})`)
        .join("; ")}.`,
    );
  }

  const paymentMedium = failed.filter((f) => f.severity === "Medium" && f.paymentEndpoint);
  if (paymentMedium.length > 0) {
    rules.push({
      id: "R3",
      description: `Failed Medium finding on a payment endpoint (release rule: ${PAYMENT_PATHS.join(", ")})`,
      findingIds: ids(paymentMedium),
      controls: controlsOf(paymentMedium),
    });
    reasons.push(`${paymentMedium.length} failed Medium finding${paymentMedium.length === 1 ? "" : "s"} on a payment endpoint: ${ids(paymentMedium).join(", ")}.`);
  }

  if (policy.failOnErrors && errored.length > 0) {
    rules.push({
      id: "R4",
      description: "A test errored (policy.json fail_on_errors: true)",
      findingIds: ids(errored),
      controls: controlsOf(errored),
    });
    reasons.push(`${errored.length} test${errored.length === 1 ? "" : "s"} errored: ${ids(errored).join(", ")}.`);
  }

  if (policy.requireScanComplete && unverified.length > 0) {
    rules.push({
      id: "R5",
      description: "Not every planned test produced a verdict (policy.json require_scan_complete: true)",
      findingIds: ids(unverified),
      controls: controlsOf(unverified),
    });
    reasons.push(`${unverified.length} planned test${unverified.length === 1 ? "" : "s"} did not produce a verdict: ${ids(unverified).join(", ")}.`);
  }

  const warnings: string[] = [];
  const nonBlocking = failed.filter((f) => !blocking.includes(f));
  if (nonBlocking.length > 0) {
    warnings.push(`${nonBlocking.length} failed finding${nonBlocking.length === 1 ? "" : "s"} below the blocking threshold: ${nonBlocking.map((f) => `${f.id} (${f.severity})`).join(", ")}.`);
  }
  const notTested = coverage.categories.filter((c) => c.status === "not_tested" || c.status === "partial");
  if (notTested.length > 0) {
    warnings.push(`${notTested.length} of ${coverage.totalControls} controls were not fully tested in this scan: ${notTested.map((c) => c.control).join(", ")} — see the coverage matrix for reasons.`);
  }
  const review = coverage.categories.filter((c) => c.reviewRequired);
  if (review.length > 0) {
    warnings.push(`${review.length} controls need manual review beyond automated testing.`);
  }

  const result = rules.length > 0 ? "blocked" : "approved";
  if (result === "approved") {
    reasons.push(`No failed finding reaches a blocking severity (block_on: ${policy.blockOn.join(", ") || "none"}).`);
    reasons.push(`All ${MANDATORY_CONTROLS.length} mandatory controls passed: ${MANDATORY_CONTROLS.join(", ")}.`);
    reasons.push("Every planned test completed without errors.");
  }

  return {
    id: decisionId,
    scanId: coverage.scanId,
    result,
    policyLabel: "policy.json",
    decidedAt,
    triggeredRules: rules,
    reasons,
    warnings,
  };
}
