/**
 * Data hooks. One query per backend resource; scans that are queued or
 * running are polled so the live monitor reflects genuine backend state.
 * Nothing here fabricates progress — a scan without backend progress simply
 * has `progress: null`.
 */
import { useMemo } from "react";
import { useQuery, useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { api, QUERY_KEYS } from "@/services";
import type { Finding, GateState, PlanAudit, PlannedTest, ReleaseDecision, Scan } from "@/types";

const POLL_MS = Number(import.meta.env.VITE_SCAN_POLL_MS ?? 1500) || 1500;

export const isActive = (scan: Scan | null | undefined): boolean => scan?.status === "queued" || scan?.status === "running";
export const isFinished = (scan: Scan | null | undefined): boolean =>
  scan?.status === "completed" || scan?.status === "failed" || scan?.status === "cancelled";

const retry = 0 as const;

export function useScans() {
  return useQuery({
    queryKey: QUERY_KEYS.scans,
    queryFn: () => api.listScans(),
    retry,
    refetchInterval: (query) => (query.state.data?.some(isActive) ? POLL_MS : false),
    refetchIntervalInBackground: true,
  });
}

export function useScan(id: string | null) {
  return useQuery({
    queryKey: QUERY_KEYS.scan(id ?? "none"),
    queryFn: () => api.getScan(id!),
    enabled: !!id,
    retry,
    refetchInterval: (query) => (isActive(query.state.data) ? POLL_MS : false),
    refetchIntervalInBackground: true,
  });
}

export function useScanFindings(id: string | null, poll = false) {
  return useQuery({
    queryKey: QUERY_KEYS.findings(id ?? "none"),
    queryFn: () => api.listFindings(id!),
    enabled: !!id,
    retry,
    refetchInterval: poll ? POLL_MS : false,
  });
}

export function useScanLogs(id: string | null, poll = false) {
  return useQuery({
    queryKey: QUERY_KEYS.logs(id ?? "none"),
    queryFn: () => api.listLogs(id!),
    enabled: !!id,
    retry,
    refetchInterval: poll ? POLL_MS : false,
  });
}

export function useScanCoverage(id: string | null) {
  return useQuery({ queryKey: QUERY_KEYS.coverage(id ?? "none"), queryFn: () => api.getCoverage(id!), enabled: !!id, retry });
}

export function useScanDecision(id: string | null) {
  return useQuery({ queryKey: QUERY_KEYS.decision(id ?? "none"), queryFn: () => api.getDecision(id!), enabled: !!id, retry, staleTime: 10_000 });
}

export function useScanEvidence(id: string | null) {
  return useQuery({ queryKey: QUERY_KEYS.evidence(id ?? "none"), queryFn: () => api.listEvidence(id!), enabled: !!id, retry });
}

export function useScanPlan(id: string | null): UseQueryResult<{ tests: PlannedTest[]; audit: PlanAudit }> {
  return useQuery({ queryKey: QUERY_KEYS.plannedTests(id ?? "none"), queryFn: () => api.getPlannedTests(id!), enabled: !!id, retry });
}

export function useScanInventory(id: string | null, enabled = true) {
  return useQuery({ queryKey: QUERY_KEYS.inventory(id ?? "none"), queryFn: () => api.getInventory(id!), enabled: !!id && enabled, retry });
}

/**
 * Decisions for several scans in one hook. Used by history tables, the
 * overview and the release gate's decision trail.
 */
export function useDecisions(scanIds: string[]): {
  results: Record<string, UseQueryResult<ReleaseDecision>>;
  loaded: Record<string, ReleaseDecision>;
} {
  const results = useQueries({
    queries: scanIds.map((id) => ({
      queryKey: QUERY_KEYS.decision(id),
      queryFn: () => api.getDecision(id),
      retry,
      staleTime: 10_000,
    })),
  });
  const key = scanIds.join("|");
  return useMemo(() => {
    const byId: Record<string, UseQueryResult<ReleaseDecision>> = {};
    const loaded: Record<string, ReleaseDecision> = {};
    results.forEach((r, i) => {
      const id = scanIds[i];
      if (!id) return;
      byId[id] = r;
      if (r.data) loaded[id] = r.data;
    });
    return { results: byId, loaded };
    // `key` stands in for the scanIds array so the memo is stable across renders.
    // Sorting re-runs only when the active sort changes; columns are static per table.
  }, [results, key]);
}

/**
 * Findings for several completed scans in one hook, used by DecisionTrendChart
 * so each scan plots its own actual severity counts.
 */
export function useFindingsMap(scanIds: string[]): Record<string, Finding[]> {
  const results = useQueries({
    queries: scanIds.map((id) => ({
      queryKey: QUERY_KEYS.findings(id),
      queryFn: () => api.listFindings(id),
      retry,
      staleTime: 10_000,
    })),
  });
  const key = scanIds.join("|");
  return useMemo(() => {
    const loaded: Record<string, Finding[]> = {};
    results.forEach((r, i) => {
      const id = scanIds[i];
      if (!id || !r.data) return;
      loaded[id] = r.data;
    });
    return loaded;
  }, [results, key]);
}

/**
 * Fail-closed gate state for one scan (spec item 22). APPROVED is returned
 * only when the backend delivered an authoritative approval.
 */
export function gateState(scan: Scan | undefined, decision: UseQueryResult<ReleaseDecision> | undefined): GateState {
  if (scan && isActive(scan)) return "pending";
  if (decision?.data) return decision.data.result;
  if (decision?.isLoading) return "pending";
  if (decision?.error) return "error";
  return "pending";
}

/** The scan a page is looking at: `?scan=` in the URL, else the newest completed scan. */
export function useSelectedScan(): {
  scanId: string | null;
  setScanId: (id: string | null) => void;
  scans: Scan[];
  scansLoading: boolean;
  scansError: unknown;
} {
  const [params, setParams] = useSearchParams();
  const raw = params.get("scan");
  const scansQuery = useScans();
  const scans = scansQuery.data ?? [];
  const scanId = raw || scans.find((s) => s.status === "completed")?.id || scans[0]?.id || null;
  const setScanId = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("scan", id);
    else next.delete("scan");
    setParams(next);
  };
  return { scanId, setScanId, scans, scansLoading: scansQuery.isLoading, scansError: scansQuery.error };
}

/** Findings across several scans (for the vulnerability centre's default view). */
export function useFindingsForScans(scanIds: string[]): { findings: Finding[]; loading: boolean; error: unknown } {
  const results = useQueries({
    queries: scanIds.map((id) => ({ queryKey: QUERY_KEYS.findings(id), queryFn: () => api.listFindings(id), retry })),
  });
  const key = scanIds.join("|");
  return useMemo(() => {
    let loading = false;
    let error: unknown = null;
    const all: Finding[] = [];
    results.forEach((r, i) => {
      if (r.isLoading) loading = true;
      if (r.error && !error) error = r.error;
      for (const f of r.data ?? []) all.push({ ...f, runId: scanIds[i] ?? f.runId });
    });
    return { findings: all, loading, error };
    // `key` stands in for the ids array so the memo stays stable across renders.
  }, [results, key]);
}
