/**
 * Browser-local metadata for things the backend has no route for yet:
 * registered project ids, release labels, uploaded OpenAPI text and known
 * run ids. It holds no security data and no secrets — only operator labels
 * and the user's own uploaded spec document.
 */
import type { Release, ScanProfile } from "@/types";

const PROJECTS_KEY = "assurix.local-projects";
const RUNS_KEY = "assurix.local-runs";

export interface LocalProjectMeta {
  releases: Release[];
  specText: string | null;
  specFilename: string | null;
  owner: string | null;
  archived: boolean;
  createdAt: string;
}

export interface LocalRunMeta {
  projectId: string;
  releaseId: string;
  releaseVersion: string;
  profile?: ScanProfile | null;
  createdAt: string;
}

function read<T>(key: string): Record<string, T> {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable (private mode / quota): metadata stays in memory only.
  }
}

export function emptyProjectMeta(): LocalProjectMeta {
  return { releases: [], specText: null, specFilename: null, owner: null, archived: false, createdAt: new Date().toISOString() };
}

export function readProjectMeta(): Record<string, LocalProjectMeta> {
  return read<LocalProjectMeta>(PROJECTS_KEY);
}

export function writeProjectMeta(next: Record<string, LocalProjectMeta>): void {
  write(PROJECTS_KEY, next);
}

export function updateProjectMeta(id: string, patch: Partial<LocalProjectMeta> | ((meta: LocalProjectMeta) => LocalProjectMeta)): LocalProjectMeta {
  const all = readProjectMeta();
  const current = all[id] ?? emptyProjectMeta();
  const next = typeof patch === "function" ? patch(current) : { ...current, ...patch };
  writeProjectMeta({ ...all, [id]: next });
  return next;
}

export function readRunMeta(): Record<string, LocalRunMeta> {
  return read<LocalRunMeta>(RUNS_KEY);
}

export function writeRunMeta(id: string, meta: LocalRunMeta): void {
  write(RUNS_KEY, { ...readRunMeta(), [id]: meta });
}
