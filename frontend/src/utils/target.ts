/**
 * Target guard (spec items 07 and 32): "authorised target selector
 * (backend-approved sandbox targets only; no arbitrary external URL entry)".
 *
 * The backend's host allowlist is authoritative. Until the backend exposes
 * that list, the web client accepts loopback targets only, so an arbitrary
 * external host cannot be entered from this UI.
 */
export function isLoopbackTarget(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
}

export function targetProblem(url: string): string | null {
  if (url.trim() === "") return "Enter the target base URL.";
  let parsed: URL | null = null;
  try {
    parsed = new URL(url.trim());
  } catch {
    return "That is not a valid URL (include http:// or https://).";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "Only http and https targets are allowed.";
  if (parsed.username || parsed.password) return "Do not put credentials in the target URL.";
  if (!isLoopbackTarget(url.trim())) return "This build accepts loopback targets only (localhost / 127.0.0.1). The backend allowlist is authoritative.";
  return null;
}
