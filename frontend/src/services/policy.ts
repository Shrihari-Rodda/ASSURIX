/**
 * Release policy, mirroring assurix/policy.json:
 *   { "block_on": ["Critical", "High"], "require_scan_complete": true, "fail_on_errors": true }
 *
 * Parsing is tolerant of extra keys (they are preserved in rawJson) and
 * returns null when the document does not have the expected shape — the UI
 * then shows the raw JSON instead of pretending to understand it.
 */
import { SEVERITY_NAMES, policyShapeSchema } from "@/types/schemas";
import type { ParsedPolicy, PolicyDoc } from "@/types";

export function parsePolicyJson(rawJson: string): ParsedPolicy | null {
  let json: unknown;
  try {
    json = JSON.parse(rawJson);
  } catch {
    return null;
  }
  const parsed = policyShapeSchema.safeParse(json);
  if (!parsed.success) return null;
  const valid = new Map<string, ParsedPolicy["blockOn"][number]>(SEVERITY_NAMES.map((s) => [s.toLowerCase(), s] as const));
  return {
    blockOn: parsed.data.block_on.filter((s) => valid.has(s.trim().toLowerCase())).map((s) => valid.get(s.trim().toLowerCase())!),
    requireScanComplete: parsed.data.require_scan_complete,
    failOnErrors: parsed.data.fail_on_errors,
  };
}

export function makePolicyDoc(rawJson: string, source: PolicyDoc["source"]): PolicyDoc {
  return { rawJson, parsed: parsePolicyJson(rawJson), source };
}
