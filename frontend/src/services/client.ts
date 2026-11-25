/**
 * Central API client (spec item 34): one fetch wrapper, base URL from
 * VITE_API_BASE_URL (falls back to the dev proxy path "/api"), bounded
 * timeouts, structured errors. Never sends ambient credentials.
 */
import { ApiError } from "@/types";

const RAW_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
const BASE_URL = (RAW_BASE || "/api").replace(/\/$/, "");
const DEFAULT_TIMEOUT_MS = 30_000;

export function apiBaseUrl(): string {
  return BASE_URL;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  timeoutMs?: number;
  asText?: boolean;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, timeoutMs = DEFAULT_TIMEOUT_MS, asText = false } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      credentials: "omit",
    });
  } catch (e) {
    clearTimeout(timer);
    const aborted = e instanceof DOMException && e.name === "AbortError";
    throw new ApiError(
      aborted ? 408 : 0,
      aborted ? "Backend request timed out" : "Backend unreachable",
      aborted ? `No response within ${Math.round(timeoutMs / 1000)}s.` : `Could not connect to ${BASE_URL}. Is the backend running?`,
    );
  }
  clearTimeout(timer);

  if (!response.ok) {
    let detail: string | undefined;
    try {
      const payload = (await response.json()) as { error?: string; message?: string; detail?: unknown };
      const d = payload.detail ?? payload.message ?? payload.error;
      detail = typeof d === "string" ? d : JSON.stringify(d);
    } catch {
      // non-JSON error body — keep the status line
    }
    const title =
      response.status === 404 ? "Not found (404)" :
      response.status === 422 ? "Rejected by the backend (422)" :
      response.status === 501 ? "Not implemented by the backend (501)" :
      `Backend error (${response.status})`;
    throw new ApiError(response.status, title, detail ?? path);
  }

  if (asText) return (await response.text()) as unknown as T;
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(570, "Malformed backend response", `Expected JSON from ${path}.`);
  }
}
