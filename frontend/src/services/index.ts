/**
 * Service seam: the real backend client or the explicit demo service,
 * chosen by the visible DEMO MODE flag. The demo service never activates
 * silently (spec item 32).
 */
import { isDemoMode } from "./demo-mode";
import { backendApi } from "./backend";
import { mockApi } from "./mock/service";
import type { AssurixApi } from "./contract";

export const api: AssurixApi = isDemoMode() ? mockApi : backendApi;

/** True when every record shown is SYNTHETIC FIXTURE data. */
export const isDemo: boolean = api.mode === "demo";

export { isDemoMode, setDemoMode, isDemoModeLocked, SYNTHETIC_FIXTURE } from "./demo-mode";
export { QUERY_KEYS } from "./contract";
export type { AssurixApi, ChatContext, ComparisonResult, ProjectList } from "./contract";
export { ApiError, ContractViolationError, EndpointUnconfirmedError } from "@/types";
