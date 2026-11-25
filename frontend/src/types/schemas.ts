/**
 * Runtime response validation (spec item 34): backend payloads are parsed
 * with Zod before they reach React. The finding schema is the frozen finding
 * format from the project brief §7 (after snake→camel normalisation).
 */
import { z } from "zod";
import { ContractViolationError, type Severity } from "./index";

const CONTROL_IDS = [
  "A01", "A02", "A03", "A04", "A05", "A06", "A07", "A08", "A09", "A10",
  "API1", "API2", "API3", "API4", "API5", "API6", "API7", "API8", "API9", "API10",
] as const;

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const tidy = (s: string): string => s.trim().toLowerCase().replace(/[\s-]+/g, "_");
const normalise = (v: unknown, fn: (s: string) => string): unknown => (typeof v === "string" ? fn(v) : v);

export const severitySchema = z
  .preprocess((v) => normalise(v, tidy), z.enum(["critical", "high", "medium", "low", "info"]))
  .transform(cap)
  .pipe(z.enum(["Critical", "High", "Medium", "Low", "Info"]));

export const controlSchema = z.preprocess((v) => normalise(v, (s) => s.trim().toUpperCase()), z.enum(CONTROL_IDS));

export const findingStatusSchema = z.preprocess(
  (v) => normalise(v, tidy),
  z.enum(["passed", "failed", "error", "not_tested", "not_applicable"]),
);

export const coverageStatusSchema = z.preprocess(
  (v) => normalise(v, tidy),
  z.enum(["passed", "failed", "partial", "not_tested", "not_applicable"]),
);

const headerRecord = z.unknown().transform((v): Record<string, string> => {
  const out: Record<string, string> = {};
  if (Array.isArray(v)) {
    for (const pair of v) {
      if (Array.isArray(pair) && pair.length >= 2) out[String(pair[0])] = String(pair[1]);
    }
  } else if (v !== null && typeof v === "object") {
    for (const [k, value] of Object.entries(v as Record<string, unknown>)) {
      out[k] = typeof value === "string" ? value : JSON.stringify(value);
    }
  }
  return out;
});

const bodyText = z.unknown().transform((v): string | null => {
  if (v === null || v === undefined) return null;
  return typeof v === "string" ? v : JSON.stringify(v, null, 2);
});

export const requestSchema = z
  .object({ method: z.string().default(""), url: z.string().default(""), headers: headerRecord, body: bodyText })
  .nullish()
  .catch(null);

export const responseSchema = z
  .object({
    status: z.coerce.number().default(0),
    statusText: z.string().default(""),
    headers: headerRecord,
    body: bodyText,
  })
  .nullish()
  .catch(null);

/** Frozen finding format, project brief §7. */
export const rawFindingSchema = z.object({
  id: z.string().min(1),
  runId: z.coerce.string().optional(),
  control: controlSchema,
  testId: z.string().min(1),
  endpoint: z.string().catch(""),
  status: findingStatusSchema,
  severity: severitySchema,
  title: z.string().min(1),
  remediation: z.string().catch(""),
  request: requestSchema,
  response: responseSchema,
  timestamp: z.string().catch(""),
  aiExplanation: z.string().nullish().transform((v) => v ?? undefined),
  aiTriage: z.string().nullish().transform((v) => v ?? undefined),
});

export const chatAnswerSchema = z
  .object({
    content: z.string().min(1),
    citedFindingIds: z.array(z.string()).default([]),
    aiGenerated: z.boolean().default(false),
    templateFallback: z.boolean().default(false),
  })
  .strip();

/** Mirrors assurix/policy.json. Unknown extra keys are preserved in rawJson. */
export const policyShapeSchema = z
  .object({
    block_on: z.array(z.string()).default([]),
    require_scan_complete: z.boolean().default(true),
    fail_on_errors: z.boolean().default(true),
  })
  .passthrough();

export type PolicyShape = z.infer<typeof policyShapeSchema>;

export const SEVERITY_NAMES: readonly Severity[] = ["Critical", "High", "Medium", "Low", "Info"];

interface SafeParse<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
}

/** Parse helper — throws ContractViolationError with the Zod diagnostics. */
export function parseOrThrow<T>(schema: SafeParse<T>, data: unknown, what = "response"): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 6)
      .map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    throw new ContractViolationError(`${what} failed validation — ${issues}`);
  }
  return result.data;
}
