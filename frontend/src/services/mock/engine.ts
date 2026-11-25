/**
 * Demo runtime: persisted in-memory state plus a simulated scan engine.
 * Progress, logs and results are produced by timers over SYNTHETIC FIXTURE
 * data. Nothing here talks to a network. State survives a page reload;
 * a simulation interrupted by a reload is marked failed rather than left
 * running forever or silently completed.
 */
import { TEST_ORDER } from "@/data/catalog";
import { buildCoverage } from "@/services/normalize";
import { parsePolicyJson } from "@/services/policy";
import type { Finding, NotificationItem, Project, ReleaseDecision, Scan, ScanModule, ScanProfile } from "@/types";
import {
  FIXTURE_NOTIFICATIONS,
  FIXTURE_POLICY_JSON,
  FIXTURE_PROJECT,
  SCAN_SEEDS,
  buildResults,
  logDecisionLine,
  logPreamble,
  logResultLine,
  makeScan,
  variantForRelease,
} from "./fixtures";
import { applyReleasePolicy } from "./rules";

const STORAGE_KEY = "assurix.demo-state.v2";
const TICK_MS = 1100;
const SIM_NOTE = "Demo simulation — SYNTHETIC FIXTURE data";

export interface DemoState {
  projects: Project[];
  /** Newest first. */
  scans: Scan[];
  findings: Record<string, Finding[]>;
  logs: Record<string, string[]>;
  decisions: Record<string, ReleaseDecision>;
  notifications: NotificationItem[];
  policyJson: string;
  specs: Record<string, string>;
  nextScan: number;
  nextFinding: number;
}

let cached: DemoState | null = null;

function decide(state: DemoState, scanId: string, results: Finding[], decidedAt: string): ReleaseDecision {
  const policy = parsePolicyJson(state.policyJson) ?? parsePolicyJson(FIXTURE_POLICY_JSON)!;
  return applyReleasePolicy(results, buildCoverage(scanId, results), policy, `D-${scanId.replace(/\D/g, "")}`, decidedAt);
}

function seed(): DemoState {
  const state: DemoState = {
    projects: [FIXTURE_PROJECT],
    scans: [],
    findings: {},
    logs: {},
    decisions: {},
    notifications: [...FIXTURE_NOTIFICATIONS],
    policyJson: FIXTURE_POLICY_JSON,
    specs: {},
    nextScan: 103,
    nextFinding: 25,
  };
  const ordered = [...SCAN_SEEDS].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  for (const seedScan of ordered) {
    const scan = makeScan(seedScan);
    const results = buildResults(scan.id, seedScan.variant, seedScan.firstFinding, scan.startedAt!);
    const decision = decide(state, scan.id, results, scan.completedAt!);
    state.scans.unshift(scan);
    state.findings[scan.id] = results;
    state.logs[scan.id] = [...logPreamble(scan), ...results.map(logResultLine), logDecisionLine(decision)];
    state.decisions[scan.id] = decision;
  }
  save(state);
  return state;
}

function save(state: DemoState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable — demo state lives in memory for this session only.
  }
}

function looksLikeState(value: unknown): value is DemoState {
  if (value === null || typeof value !== "object") return false;
  const v = value as Partial<DemoState>;
  return Array.isArray(v.scans) && Array.isArray(v.projects) && !!v.findings && typeof v.findings === "object" && typeof v.policyJson === "string";
}

export function loadState(): DemoState {
  if (cached) return cached;
  let state: DemoState | null = null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (looksLikeState(parsed)) state = parsed;
  } catch {
    state = null;
  }
  if (!state) {
    cached = seed();
    return cached;
  }

  const now = new Date().toISOString();
  for (const scan of state.scans) {
    if (scan.status === "queued" || scan.status === "running") {
      scan.status = "failed";
      scan.completedAt = now;
      scan.progress = null;
      scan.errorReason = "The demo simulation was interrupted by a page reload. Start a new scan.";
    }
  }
  // Fixture scans are always present so the demo story is walkable.
  const have = new Set(state.scans.map((s) => s.id));
  const policy = parsePolicyJson(state.policyJson) ?? parsePolicyJson(FIXTURE_POLICY_JSON)!;
  for (const seedScan of SCAN_SEEDS) {
    if (have.has(seedScan.id)) continue;
    const scan = makeScan(seedScan);
    const results = buildResults(scan.id, seedScan.variant, seedScan.firstFinding, scan.startedAt!);
    const decision = applyReleasePolicy(results, buildCoverage(scan.id, results), policy, `D-${seedScan.id.slice(2)}`, scan.completedAt!);
    state.scans.push(scan);
    state.findings[scan.id] = results;
    state.logs[scan.id] = [...logPreamble(scan), ...results.map(logResultLine), logDecisionLine(decision)];
    state.decisions[scan.id] = decision;
  }
  state.scans.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  save(state);
  cached = state;
  return state;
}

/* ------------------------------------------------------------------ */
/* Simulated scan                                                      */
/* ------------------------------------------------------------------ */

export interface SimInput {
  projectId: string;
  releaseId: string;
  releaseVersion: string;
  profile: ScanProfile;
  linkedScanId: string | null;
  baseUrl: string;
}

export function startSimulatedScan(state: DemoState, input: SimInput): Scan {
  const id = `S-${state.nextScan++}`;
  const createdAt = new Date();
  const startedAt = new Date(createdAt.getTime() + 1000);
  const results = buildResults(id, variantForRelease(input.releaseId), state.nextFinding, startedAt.toISOString());
  state.nextFinding += TEST_ORDER.length;

  const scan: Scan = {
    id,
    projectId: input.projectId,
    releaseId: input.releaseId,
    releaseVersion: input.releaseVersion,
    profile: input.profile,
    modules: ["web", "api"],
    status: "queued",
    baseUrl: input.baseUrl,
    policyId: "policy",
    linkedScanId: input.linkedScanId,
    startedAt: null,
    completedAt: null,
    durationMs: null,
    progress: {
      percent: 0,
      currentModule: null,
      modules: [
        { module: "web", status: "pending" },
        { module: "api", status: "pending" },
      ],
      note: SIM_NOTE,
    },
    errorReason: null,
    createdAt: createdAt.toISOString(),
  };
  const lines = [...logPreamble(scan), ...results.map(logResultLine)];

  state.scans.unshift(scan);
  state.findings[id] = [];
  state.logs[id] = [];
  save(state);

  const total = results.length;
  const webTotal = results.filter((r) => r.module === "web").length;
  let tick = 0;
  const timer = window.setInterval(() => {
    tick++;
    if (scan.status === "cancelled") {
      window.clearInterval(timer);
      return;
    }
    if (tick === 1) {
      scan.status = "running";
      scan.startedAt = new Date().toISOString();
    }
    const done = Math.min(Math.max(0, tick - 1), total);
    const revealed = results.slice(0, done);
    const webDone = revealed.filter((r) => r.module === "web").length;
    const current: ScanModule | null = done < total ? (results[Math.min(done, total - 1)]?.module ?? null) : null;
    const moduleRow = (module: ScanModule, doneCount: number, moduleTotal: number): { module: ScanModule; status: "pending" | "running" | "completed"; testsDone: number; testsTotal: number } => ({
      module,
      status: doneCount >= moduleTotal ? "completed" : current === module ? "running" : "pending",
      testsDone: doneCount,
      testsTotal: moduleTotal,
    });

    state.findings[id] = revealed;
    state.logs[id] = lines.slice(0, 4 + done);
    scan.progress = {
      percent: Math.round((done / total) * 100),
      currentModule: current,
      modules: [moduleRow("web", webDone, webTotal), moduleRow("api", done - webDone, total - webTotal)],
      note: SIM_NOTE,
    };

    if (done >= total) {
      window.clearInterval(timer);
      const completedAt = new Date().toISOString();
      const decision = decide(state, id, results, completedAt);
      scan.status = "completed";
      scan.completedAt = completedAt;
      scan.durationMs = Math.max(0, Date.parse(completedAt) - Date.parse(scan.startedAt ?? completedAt));
      scan.progress = null;
      state.findings[id] = results;
      state.logs[id] = [...lines, logDecisionLine(decision)];
      state.decisions[id] = decision;
      state.notifications.unshift({
        id: `n_${Date.now()}`,
        kind: decision.result === "blocked" ? "release_blocked" : "retest_result",
        title: decision.result === "blocked" ? `Release blocked: ${scan.releaseVersion ?? id} (${id})` : `Scan ${id}: GO for ${scan.releaseVersion ?? "release"}`,
        detail: decision.reasons[0] ?? "",
        createdAt: completedAt,
        read: false,
        link: `/app/release-gate?scan=${id}`,
      });
    }
    save(state);
  }, TICK_MS);

  return scan;
}

export function cancelSimulatedScan(state: DemoState, id: string): boolean {
  const scan = state.scans.find((s) => s.id === id);
  if (!scan || (scan.status !== "queued" && scan.status !== "running")) return false;
  scan.status = "cancelled";
  scan.completedAt = new Date().toISOString();
  scan.progress = null;
  save(state);
  return true;
}
