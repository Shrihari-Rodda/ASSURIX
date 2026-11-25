/** Formatting helpers. All numeric output uses tabular numerals via CSS. */

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms}ms`;
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

export function formatElapsed(from: string | Date | null | undefined, now: number = Date.now()): string {
  if (!from) return "—";
  const t = typeof from === "string" ? new Date(from).getTime() : from.getTime();
  if (Number.isNaN(t)) return "—";
  return formatDuration(Math.max(0, now - t));
}

/** Truncate the middle of a path so {id} params stay visible. */
export function shortenPath(path: string, max = 42): string {
  if (path.length <= max) return path;
  return `${path.slice(0, max - 8)}…${path.slice(-6)}`;
}

export function pluralize(n: number, singular: string, plural?: string): string {
  return `${n} ${n === 1 ? singular : (plural ?? `${singular}s`)}`;
}

/** Short uppercase ID for display, e.g. F-07, S-101. */
export function shortId(id: string): string {
  return id.toUpperCase();
}
