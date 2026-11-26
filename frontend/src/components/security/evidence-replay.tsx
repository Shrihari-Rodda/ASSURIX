/**
 * Evidence Replay: a step-by-step, judge-friendly replay of a stored finding.
 *
 * This is a replay of already-captured, redacted evidence. It does not send
 * new requests to the target and it does not invent baseline exchanges: the
 * request/response panels come from the finding's stored exchange, while the
 * surrounding steps explain the deterministic test logic and verdict rule.
 */
import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { Finding } from "@/types";

type ReplayKind = "context" | "request" | "response" | "verdict";

interface ReplayStep {
  title: string;
  actor: string;
  detail: string;
  kind: ReplayKind;
  evidenceLabel: string;
}

function requestText(finding: Finding): string {
  if (!finding.request) return "No stored request was captured for this finding.";
  const headers = Object.entries(finding.request.headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  return `${finding.request.method} ${finding.request.url}${headers ? `\n${headers}` : ""}${
    finding.request.body ? `\n\n${finding.request.body}` : ""
  }`;
}

function responseText(finding: Finding): string {
  if (!finding.response) return "No stored response was captured for this finding.";
  const headers = Object.entries(finding.response.headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  return `HTTP ${finding.response.status} ${finding.response.statusText}${headers ? `\n${headers}` : ""}${
    finding.response.body ? `\n\n${finding.response.body}` : ""
  }`;
}

function proofPoints(finding: Finding): string[] {
  const body = finding.response?.body ?? "";
  if (!body) return [];
  const interesting = body
    .split("\n")
    .map((line) => line.trim())
    .filter((line) =>
      /"(id|user_id|owner_id|owner|username|role|is_admin|amount|balance|status|debug|database|allowed_origins|environment)"/i.test(line),
    )
    .slice(0, 6);
  return interesting;
}

function contextStep(finding: Finding): ReplayStep {
  switch (finding.testId) {
    case "BOLA-001":
      return {
        title: "Authenticate as User A",
        actor: "ASSURIX engine",
        detail:
          "The engine logs in with the stored User A test account. The token is redacted before storage, so the replay shows the credential reference only, never the secret.",
        kind: "context",
        evidenceLabel: "Test setup from template logic",
      };
    case "BFLA-001":
      return {
        title: "Confirm a normal user session",
        actor: "ASSURIX engine",
        detail:
          "The engine uses a normal, non-admin test user and verifies that identity before attempting the privileged function.",
        kind: "context",
        evidenceLabel: "Test setup from template logic",
      };
    case "AUTH-001":
      return {
        title: "Prepare unauthenticated probes",
        actor: "ASSURIX engine",
        detail:
          "The engine prepares protected-endpoint requests with missing or invalid authentication. No valid user token is used for the decisive probe.",
        kind: "context",
        evidenceLabel: "Test setup from template logic",
      };
    case "RATE-001":
      return {
        title: "Prepare a bounded login burst",
        actor: "ASSURIX engine",
        detail:
          "The engine sends a small, bounded set of invalid login attempts and watches whether the target starts rate limiting.",
        kind: "context",
        evidenceLabel: "Test setup from template logic",
      };
    case "MASS-001":
      return {
        title: "Load the normal profile baseline",
        actor: "ASSURIX engine",
        detail:
          "The engine first confirms the test user is a normal user, then attempts to submit restricted privilege fields.",
        kind: "context",
        evidenceLabel: "Test setup from template logic",
      };
    case "INJ-001":
      return {
        title: "Prepare harmless injection probes",
        actor: "ASSURIX engine",
        detail:
          "The engine sends inert markers and checks whether the target reflects them unsafely or leaks database errors. No JavaScript is executed by the scanner.",
        kind: "context",
        evidenceLabel: "Test setup from template logic",
      };
    case "HEADERS-001":
      return {
        title: "Request the target surface",
        actor: "ASSURIX engine",
        detail:
          "The engine requests the endpoint and inspects response headers, CORS behaviour and error leakage.",
        kind: "context",
        evidenceLabel: "Test setup from template logic",
      };
    case "INV-001":
      return {
        title: "Probe candidate inventory paths",
        actor: "ASSURIX engine",
        detail:
          "The engine checks a bounded list of likely undocumented paths and compares what responds against the documented API inventory.",
        kind: "context",
        evidenceLabel: "Test setup from template logic",
      };
    default:
      return {
        title: "Prepare the deterministic test",
        actor: "ASSURIX engine",
        detail: `The engine runs ${finding.testId} against ${finding.endpoint} using the stored test context for this scan.`,
        kind: "context",
        evidenceLabel: "Test setup from template logic",
      };
  }
}

function attackStep(finding: Finding): ReplayStep {
  switch (finding.testId) {
    case "BOLA-001":
      return {
        title: "Swap the object ID",
        actor: "User A session",
        detail:
          "User A requests another user's transaction object. A secure API must reject this with 401, 403 or an ownership-safe 404.",
        kind: "request",
        evidenceLabel: "Stored request evidence",
      };
    case "BFLA-001":
      return {
        title: "Call the admin function as a normal user",
        actor: "Normal user session",
        detail:
          "The normal user requests the privileged endpoint. A secure API must enforce function-level authorization and reject the call.",
        kind: "request",
        evidenceLabel: "Stored request evidence",
      };
    case "AUTH-001":
      return {
        title: "Request protected data without valid auth",
        actor: "Unauthenticated probe",
        detail:
          "The probe asks for protected data without a valid bearer token. A secure API must return 401 or 403 and no protected data.",
        kind: "request",
        evidenceLabel: "Stored request evidence",
      };
    case "MASS-001":
      return {
        title: "Submit restricted privilege fields",
        actor: "Normal user session",
        detail:
          "The profile update includes fields such as role or is_admin. A secure API must ignore or reject restricted fields.",
        kind: "request",
        evidenceLabel: "Stored request evidence",
      };
    case "INJ-001":
      return {
        title: "Send the injection marker",
        actor: "ASSURIX engine",
        detail:
          "The marker is sent as inert text. The verdict depends on whether the response reflects it unescaped or leaks database errors.",
        kind: "request",
        evidenceLabel: "Stored request evidence",
      };
    case "INV-001":
      return {
        title: "Request the undocumented candidate path",
        actor: "Unauthenticated probe",
        detail:
          "The engine requests the candidate path and checks whether sensitive configuration or undocumented functionality is exposed.",
        kind: "request",
        evidenceLabel: "Stored request evidence",
      };
    default:
      return {
        title: "Send the stored test request",
        actor: "ASSURIX engine",
        detail: `The engine sends the decisive ${finding.testId} request to ${finding.endpoint}.`,
        kind: "request",
        evidenceLabel: "Stored request evidence",
      };
  }
}

function buildSteps(finding: Finding): ReplayStep[] {
  const verdict =
    finding.status === "failed"
      ? "Vulnerability confirmed"
      : finding.status === "passed"
        ? "Control held"
        : "Result inconclusive";
  const verdictDetail =
    finding.status === "failed"
      ? `Observed: ${finding.observedSummary}. Expected: ${finding.expectedBehaviour} The stored response satisfies the deterministic failure rule for ${finding.testId}.`
      : finding.status === "passed"
        ? `Observed: ${finding.observedSummary}. Expected: ${finding.expectedBehaviour} The stored response satisfies the deterministic pass rule for ${finding.testId}.`
        : `Observed: ${finding.observedSummary}. Expected: ${finding.expectedBehaviour} The test could not produce a confirmed verdict, so it is not treated as passed.`;

  return [
    contextStep(finding),
    attackStep(finding),
    {
      title: "Observe the target response",
      actor: "Target application",
      detail:
        "This is the stored, redacted response captured during the scan. The replay does not send a new request.",
      kind: "response",
      evidenceLabel: "Stored response evidence",
    },
    {
      title: verdict,
      actor: "Deterministic rule",
      detail: verdictDetail,
      kind: "verdict",
      evidenceLabel: "Rule verdict from stored evidence",
    },
  ];
}

export function EvidenceReplay({ finding }: { finding: Finding }) {
  const steps = useMemo(() => buildSteps(finding), [finding]);
  const points = useMemo(() => proofPoints(finding), [finding]);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setActive(0);
    setPlaying(false);
  }, [finding.id, finding.runId]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setActive((current) => {
        if (current >= steps.length - 1) {
          setPlaying(false);
          return current;
        }
        return current + 1;
      });
    }, 1800);
    return () => window.clearInterval(timer);
  }, [playing, steps.length]);

  const step = steps[active];
  const failed = finding.status === "failed";

  return (
    <section className="rounded-[4px] border border-accent/25 bg-accent/5 p-4" aria-label="Evidence replay">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="micro-label text-accent">Evidence Replay</h4>
          <p className="mt-1 text-2xs leading-relaxed text-ink-muted">
            Step-by-step replay of stored, redacted evidence. No new request is sent to the target.
          </p>
        </div>
        <span className={`inline-flex items-center gap-1 rounded-[3px] border px-2 py-1 font-mono text-[10px] uppercase tracking-wide ${failed ? "border-critical/40 bg-critical/10 text-critical" : "border-success/40 bg-success/10 text-success"}`}>
          {failed ? <ShieldAlert size={11} aria-hidden /> : <ShieldCheck size={11} aria-hidden />}
          {finding.status}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPlaying((value) => !value)}
          className="inline-flex items-center gap-1.5 rounded-[3px] border border-accent/40 bg-accent/10 px-3 py-1.5 text-2xs font-medium text-accent hover:bg-accent/15"
        >
          {playing ? <Pause size={12} aria-hidden /> : <Play size={12} aria-hidden />}
          {playing ? "Pause" : "Play replay"}
        </button>
        <button
          type="button"
          onClick={() => setActive((value) => Math.max(0, value - 1))}
          disabled={active === 0}
          className="inline-flex items-center gap-1 rounded-[3px] border border-hairline px-2.5 py-1.5 text-2xs text-ink-muted disabled:opacity-40"
        >
          <ChevronLeft size={12} aria-hidden /> Previous
        </button>
        <button
          type="button"
          onClick={() => setActive((value) => Math.min(steps.length - 1, value + 1))}
          disabled={active === steps.length - 1}
          className="inline-flex items-center gap-1 rounded-[3px] border border-hairline px-2.5 py-1.5 text-2xs text-ink-muted disabled:opacity-40"
        >
          Next <ChevronRight size={12} aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => {
            setActive(0);
            setPlaying(false);
          }}
          className="inline-flex items-center gap-1 rounded-[3px] border border-hairline px-2.5 py-1.5 text-2xs text-ink-muted"
        >
          <RotateCcw size={12} aria-hidden /> Restart
        </button>
        <span className="ml-auto font-mono text-[10px] uppercase tracking-wide text-ink-muted">
          Step {active + 1} / {steps.length}
        </span>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div
          className="h-full bg-accent transition-all duration-500"
          style={{ width: `${((active + 1) / steps.length) * 100}%` }}
        />
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        {steps.map((item, index) => (
          <button
            key={item.title}
            type="button"
            onClick={() => {
              setActive(index);
              setPlaying(false);
            }}
            className={`rounded-[3px] border px-2.5 py-2 text-left text-[10px] leading-snug ${index === active ? "border-accent/50 bg-accent/10 text-ink" : "border-hairline bg-surface-1 text-ink-muted"}`}
          >
            <span className="font-mono text-accent">{index + 1}.</span> {item.title}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-[4px] border border-hairline bg-surface-1 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-surface-2 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-muted">
            {step.actor}
          </span>
          <span className="font-mono text-[10px] uppercase tracking-wide text-ink-muted">{step.evidenceLabel}</span>
        </div>
        <h5 className="mt-2 text-sm font-semibold text-ink">{step.title}</h5>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">{step.detail}</p>

        {step.kind === "request" && (
          <pre className="mt-3 max-h-56 overflow-y-auto rounded-[4px] border border-hairline bg-canvas p-3 font-mono text-2xs text-ink-muted whitespace-pre-wrap">
            {requestText(finding)}
          </pre>
        )}
        {step.kind === "response" && (
          <>
            <pre className="mt-3 max-h-64 overflow-y-auto rounded-[4px] border border-hairline bg-canvas p-3 font-mono text-2xs text-ink-muted whitespace-pre-wrap">
              {responseText(finding)}
            </pre>
            {points.length > 0 && (
              <div className="mt-3 rounded-[4px] border border-critical/25 bg-critical/5 p-3">
                <p className="micro-label text-critical">Proof points in stored response</p>
                <ul className="mt-1 space-y-1 font-mono text-[10px] text-ink-muted">
                  {points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {step.kind === "verdict" && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-[4px] border border-hairline bg-surface-2 p-3">
              <p className="micro-label">Expected</p>
              <p className="mt-1 text-2xs leading-relaxed text-ink-muted">{finding.expectedBehaviour}</p>
            </div>
            <div className={`rounded-[4px] border p-3 ${failed ? "border-critical/30 bg-critical/5" : "border-success/30 bg-success/5"}`}>
              <p className="micro-label">Observed</p>
              <p className="mt-1 text-2xs leading-relaxed text-ink">{finding.observedSummary}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
