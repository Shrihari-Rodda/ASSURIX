/**
 * ASSURIX application root: React Router, TanStack Query, Sonner toasts,
 * and the Radix tooltip provider. The routing tree maps every sidebar item
 * to a real page or an explicit PlannedPage — zero dead links.
 */
import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { TooltipRoot } from "@/components/ui/overlay";
import { PageSkeleton } from "@/components/ui/feedback";
import { PlannedPage } from "@/components/ui/planned";
import AppShell from "@/components/layout/app-shell";

const Overview = lazy(() => import("@/pages/overview"));
const Projects = lazy(() => import("@/pages/projects"));
const ScanHistory = lazy(() => import("@/pages/scan-history"));
const NewScan = lazy(() => import("@/pages/new-scan"));
const ScanMonitor = lazy(() => import("@/pages/scan-monitor"));
const Findings = lazy(() => import("@/pages/findings"));
const OwaspWeb = lazy(() => import("@/pages/owasp-web"));
const OwaspApi = lazy(() => import("@/pages/owasp-api"));
const Inventory = lazy(() => import("@/pages/inventory"));
const ReleaseGate = lazy(() => import("@/pages/release-gate"));
const Retest = lazy(() => import("@/pages/retest"));
const EvidenceVault = lazy(() => import("@/pages/evidence-vault"));
const Reports = lazy(() => import("@/pages/reports"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 8_000, refetchOnWindowFocus: false },
  },
});

function Loading() {
  return <PageSkeleton />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipRoot>
        <BrowserRouter>
          <Routes>
            <Route path="/app" element={<AppShell />}>
              <Route index element={<Navigate to="overview" replace />} />
              <Route path="overview" element={<Suspense fallback={<Loading />}><Overview /></Suspense>} />
              <Route path="projects" element={<Suspense fallback={<Loading />}><Projects /></Suspense>} />
              <Route path="scans" element={<Suspense fallback={<Loading />}><ScanHistory /></Suspense>} />
              <Route path="scans/new" element={<Suspense fallback={<Loading />}><NewScan /></Suspense>} />
              <Route path="scans/:id" element={<Suspense fallback={<Loading />}><ScanMonitor /></Suspense>} />
              <Route path="findings" element={<Suspense fallback={<Loading />}><Findings /></Suspense>} />
              <Route path="owasp/web" element={<Suspense fallback={<Loading />}><OwaspWeb /></Suspense>} />
              <Route path="owasp/api" element={<Suspense fallback={<Loading />}><OwaspApi /></Suspense>} />
              <Route path="inventory" element={<Suspense fallback={<Loading />}><Inventory /></Suspense>} />
              <Route path="release-gate" element={<Suspense fallback={<Loading />}><ReleaseGate /></Suspense>} />
              <Route path="retest" element={<Suspense fallback={<Loading />}><Retest /></Suspense>} />
              <Route path="evidence" element={<Suspense fallback={<Loading />}><EvidenceVault /></Suspense>} />
              <Route path="reports" element={<Suspense fallback={<Loading />}><Reports /></Suspense>} />
              {/* P1 Planned */}
              <Route path="remediation" element={<PlannedPage title="Remediation workspace" index="20" what="Kanban board with drag-and-drop backed by spring physics. Cards move to Verified only after a backend-confirmed retest." priority="P1" />} />
              <Route path="policy" element={<PlannedPage title="Security policy" index="23" what="Policy list, severity limits, mandatory test IDs, evidence requirement, scanner-error handling. Backend validates and audits changes." priority="P1" />} />
              <Route path="passport" element={<PlannedPage title="Digital release passport" index="24" what="Backend-issued evidence manifest fingerprint with download and optional verification QR. A hash is not a signature or a guarantee of security." priority="P1" />} />
              <Route path="releases" element={<PlannedPage title="Release history" index="26" what="Chronological releases with scan status, decision, policy version, evidence reference, finding counts and comparison links." priority="P1" />} />
              {/* P2 Planned */}
              <Route path="risk-map" element={<PlannedPage title="Application risk map" index="16" what="React Flow graph of components and endpoints derived from the actual inventory, with severity legend, zoom, pan and linked findings." priority="P2" />} />
              <Route path="integrations" element={<PlannedPage title="Integrations" index="27" what="Cards for ZAP, Bandit, pip-audit, API test runner, GitHub and CI/CD with connection status and tool versions." priority="P2" />} />
              <Route path="audit" element={<PlannedPage title="Audit logs & team" index="29" what="Audit table (actor, action, target, timestamp, outcome) and team table. The backend enforces permissions; UI hiding is not access control." priority="P2" />} />
              <Route path="settings" element={<PlannedPage title="Settings & documentation" index="30" what="Profile, theme, preferences, report options, API connection status, supported tests, user guide, limitations and keyboard shortcuts." priority="P2" />} />
            </Route>
            <Route path="*" element={<Navigate to="/app/overview" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster
          position="bottom-right"
          toastOptions={{
            className: "!rounded-[4px] !border !border-hairline !bg-surface-2 !text-ink !font-sans !text-xs !shadow-[0_12px_32px_rgba(0,0,0,0.5)]",
          }}
        />
      </TooltipRoot>
    </QueryClientProvider>
  );
}
