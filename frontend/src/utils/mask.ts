/**
 * Client-side masking — defence in depth (spec item 32).
 *
 * The backend masks secrets before storage; this re-applies masking at the
 * service boundary so nothing token-, password- or card-like can reach the
 * DOM, a download or an LLM even if an upstream step missed it. Already
 * masked values ("[REDACTED]") pass through unchanged.
 */
import type { RedactedHttpRequest, RedactedHttpResponse } from "@/types";

const SENSITIVE_HEADER =
  /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|api[-_]?key|x-auth-token|x-session(?:-id)?|x-csrf-token|authentication)$/i;

const JSON_SECRET =
  /("(?:password|passwd|pwd|secret|client_secret|token|access_token|refresh_token|id_token|api[_-]?key|apikey|authorization|cookie|set-cookie|session|credential|cvv|cvc|card[_-]?number)"\s*:\s*")((?:[^"\\]|\\.)*)(")/gi;

const SCHEME_TOKEN = /\b(bearer|basic|token)\s+[A-Za-z0-9\-._~+/=]{6,}/gi;

const LABELLED_SECRET = /\b(password|passwd|pwd|secret|api[_-]?key|apikey|cvv|cvc)\s*[:=]\s*("[^"]*"|[^\s,;&}\]]+)/gi;

const DIGIT_RUN = /\b\d(?:[ -]?\d){12,18}\b/g;

function luhnOk(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

export function maskText(text: string): string {
  if (typeof text !== "string" || text.length === 0) return text;
  let out = text.replace(JSON_SECRET, "$1[REDACTED]$3");
  out = out.replace(SCHEME_TOKEN, "$1 [REDACTED]");
  out = out.replace(LABELLED_SECRET, "$1=[REDACTED]");
  out = out.replace(DIGIT_RUN, (run) => {
    const digits = run.replace(/\D/g, "");
    const looksLikeCard = digits.length >= 13 && digits.length <= 19 && luhnOk(digits);
    return looksLikeCard ? `[REDACTED ···${digits.slice(-4)}]` : run;
  });
  return out;
}

function maskHeaderValue(value: string): string {
  const scheme = value.match(/^(Bearer|Basic|Token)\s+/i);
  return scheme ? `${scheme[1]} [REDACTED]` : "[REDACTED]";
}

export function maskHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    out[key] = SENSITIVE_HEADER.test(key) ? maskHeaderValue(value) : maskText(value);
  }
  return out;
}

export function maskRequest(request: RedactedHttpRequest): RedactedHttpRequest {
  return {
    method: String(request.method ?? "").toUpperCase(),
    url: maskText(String(request.url ?? "")),
    headers: maskHeaders(request.headers ?? {}),
    body: request.body ? maskText(request.body) : null,
  };
}

export function maskResponse(response: RedactedHttpResponse): RedactedHttpResponse {
  return {
    status: Number(response.status),
    statusText: maskText(String(response.statusText ?? "")),
    headers: maskHeaders(response.headers ?? {}),
    body: response.body ? maskText(response.body) : null,
  };
}
