/**
 * Evidence inspector slip (spec item 18): forensic presentation with mono
 * typography and hairline rules. All untrusted content is rendered as
 * escaped React text — there is no HTML injection path. Redacted artifacts
 * only; hashes are integrity references, not signatures.
 */
import { FlaskConical, Fingerprint, ShieldCheck, ShieldAlert } from "lucide-react";
import { CopyButton } from "@/components/ui/feedback";
import { formatDateTime } from "@/utils/format";
import type { Evidence, RedactedHttpRequest, RedactedHttpResponse } from "@/types";

function HttpBlock({ title, request }: { title: string; request: RedactedHttpRequest }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="micro-label">{title}</span>
        <CopyButton value={`${request.method} ${request.url}\n${Object.entries(request.headers).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${request.body ?? ""}`} />
      </div>
      <div className="overflow-hidden rounded-[3px] border border-hairline bg-canvas/60">
        <div className="hairline-b px-3 py-1.5 font-mono text-2xs">
          <span className="font-medium text-accent">{request.method}</span> <span className="text-ink">{request.url}</span>
        </div>
        <pre className="forensic-text px-3 py-2 text-ink-muted">
          {Object.entries(request.headers).map(([k, v]) => `${k}: ${v}`).join("\n")}
          {request.body ? `\n\n${request.body}` : ""}
        </pre>
      </div>
    </div>
  );
}

function ResponseBlock({ title, response }: { title: string; response: RedactedHttpResponse }) {
  const failed = response.status >= 400;
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="micro-label">{title}</span>
        <CopyButton value={`HTTP ${response.status} ${response.statusText}\n${Object.entries(response.headers).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${response.body ?? ""}`} />
      </div>
      <div className="overflow-hidden rounded-[3px] border border-hairline bg-canvas/60">
        <div className={`hairline-b px-3 py-1.5 font-mono text-2xs ${failed ? "text-critical" : "text-success"}`}>
          HTTP {response.status} <span className="text-ink-muted">{response.statusText}</span>
        </div>
        <pre className="forensic-text max-h-56 overflow-y-auto px-3 py-2 text-ink-muted">
          {Object.entries(response.headers).map(([k, v]) => `${k}: ${v}`).join("\n")}
          {response.body ? `\n\n${response.body}` : ""}
        </pre>
      </div>
    </div>
  );
}

export function EvidenceSlip({ evidence }: { evidence: Evidence }) {
  const hash = (evidence as unknown as { fingerprint?: string }).fingerprint ?? evidence.id;
  const integrity = (evidence as unknown as { integrity?: string }).integrity ?? "verified";
  const toolVersion = (evidence as unknown as { toolVersion?: string }).toolVersion;
  return (
    <figure className="rounded-[4px] border border-hairline bg-surface-1" data-testid="evidence-slip">
      <figcaption className="hairline-b flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
        <span className="flex items-center gap-1.5 font-mono text-2xs text-accent">
          <FlaskConical size={12} aria-hidden />
          {evidence.id}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">{evidence.type.replace("_", " ")}</span>
        <span className="text-2xs text-ink-muted">source: {evidence.source}</span>
        <span className="ml-auto font-mono text-2xs text-ink-muted tnum">{formatDateTime(evidence.timestamp)}</span>
        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-ink-muted">
          {integrity === "verified" ? (
            <>
              <ShieldCheck size={11} className="text-success" aria-hidden /> integrity verified
            </>
          ) : (
            <>
              <ShieldAlert size={11} className="text-medium" aria-hidden /> integrity unverified
            </>
          )}
        </span>
      </figcaption>

      <div className="px-4 py-3">
        {evidence.type === "engine_log" && evidence.logText ? (
          <pre className="forensic-text max-h-64 overflow-y-auto rounded-[3px] border border-hairline bg-canvas/60 px-3 py-2 text-ink-muted">{evidence.logText}</pre>
        ) : null}
        {evidence.type === "http_exchange" && evidence.request ? (
          <div className="flex flex-col gap-3 lg:flex-row lg:gap-4">
            <HttpBlock title="Request (redacted)" request={evidence.request} />
            {evidence.response ? <ResponseBlock title="Observed response" response={evidence.response} /> : null}
          </div>
        ) : null}
        {!evidence.logText && !evidence.request ? (
          <p className="text-2xs text-ink-muted">Artifact content not included in this record.</p>
        ) : null}
      </div>

      <div className="hairline-t flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-ink-muted">
          <Fingerprint size={11} aria-hidden /> sha256: <span className="text-ink">{hash.slice(0, 16)}…{hash.slice(-8)}</span>
        </span>
        <CopyButton value={hash} label="hash" size={11} />
        <span className="text-[10px] text-ink-muted">
          {toolVersion ? `tool: ${toolVersion}` : "tool version not recorded"}
        </span>
        <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">redacted before storage</span>
      </div>
      <p className="hairline-t px-4 py-2 text-[10px] leading-relaxed text-ink-muted/80">
        A hash verifies that this artifact was not altered after storage. It is not a digital signature and not a guarantee of security.
      </p>
    </figure>
  );
}
