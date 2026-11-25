/**
 * Minimal OpenAPI path extraction for the API inventory.
 *
 * JSON documents are parsed properly. YAML documents get a best-effort
 * line match for paths and methods only (the caller is told so) — no YAML
 * dependency is pulled in for one read-only view.
 */
import type { ApiEndpoint } from "@/types";
import type { SpecPath } from "./normalize";

export interface SpecSummary {
  paths: SpecPath[];
  /** true when the document was fully parsed (JSON). */
  fullyParsed: boolean;
  format: "json" | "yaml" | "unparsed" | "none";
  title: string | null;
  version: string | null;
}

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

function rolesOf(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(String).join(", ") || null;
  return null;
}

export function summariseSpec(specText: string | null): SpecSummary {
  if (!specText || specText.trim() === "") {
    return { paths: [], fullyParsed: false, format: "none", title: null, version: null };
  }
  let doc: unknown;
  try {
    doc = JSON.parse(specText);
  } catch {
    // Best-effort YAML path/method match (no YAML parser): a top-level
    // `paths:` block, two-space-indented paths, four-space-indented methods.
    // Security requirements are not read from YAML.
    const paths: SpecPath[] = [];
    let inPaths = false;
    let currentPath: string | null = null;
    for (const line of specText.split(/\r?\n/)) {
      if (/^\S/.test(line)) {
        inPaths = /^paths:\s*$/.test(line);
        currentPath = null;
        continue;
      }
      if (!inPaths) continue;
      const pathMatch = line.match(/^ {2}(\/[^#\s]*):\s*$/);
      if (pathMatch) {
        currentPath = pathMatch[1];
        continue;
      }
      const methodMatch = line.match(/^ {4}(get|post|put|patch|delete):\s*$/i);
      if (methodMatch && currentPath) {
        const method = methodMatch[1].toUpperCase() as ApiEndpoint["method"];
        if (!paths.some((p) => p.path === currentPath && p.method === method)) {
          paths.push({ method, path: currentPath, requiresAuth: null, roles: null });
        }
      }
    }
    return { paths, fullyParsed: false, format: "yaml", title: null, version: null };
  }

  if (doc === null || typeof doc !== "object") {
    return { paths: [], fullyParsed: false, format: "unparsed", title: null, version: null };
  }
  const root = doc as Record<string, unknown>;
  const info = (root.info && typeof root.info === "object" ? root.info : {}) as Record<string, unknown>;
  const pathsObj = (root.paths && typeof root.paths === "object" ? root.paths : {}) as Record<string, unknown>;
  const rootSecurity = Array.isArray(root.security) && root.security.length > 0;

  const paths: SpecPath[] = [];
  for (const [path, item] of Object.entries(pathsObj)) {
    if (item === null || typeof item !== "object") continue;
    for (const method of METHODS) {
      const op = (item as Record<string, unknown>)[method];
      if (op === null || typeof op !== "object") continue;
      const operation = op as Record<string, unknown>;
      const sec = Array.isArray(operation.security) ? operation.security.length > 0 : rootSecurity;
      paths.push({
        method: method.toUpperCase() as ApiEndpoint["method"],
        path,
        requiresAuth: sec,
        roles: rolesOf(operation["x-roles"] ?? operation["x-assurix-roles"]),
      });
    }
  }
  return {
    paths,
    fullyParsed: true,
    format: "json",
    title: typeof info.title === "string" ? info.title : null,
    version: typeof info.version === "string" ? info.version : null,
  };
}
