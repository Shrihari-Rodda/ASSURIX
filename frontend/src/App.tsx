/**
 * ASSURIX application root: React Router, TanStack Query, Sonner toasts,
 * and the Radix tooltip provider. The routing tree maps every sidebar item
 * to a real page — zero dead links and no placeholder navigation.
 */
import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { TooltipRoot } from "@/components/ui/overlay";
import { PageSkeleton } from "@/components/ui/feedback";
import AppShell from "@/components/layout/app-shell";

const Landing = lazy(() => import("@/pages/landing"));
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
const AttackPaths = lazy(() => import("@/pages/attack-paths"));
const Settings = lazy(() => import("@/pages/settings"));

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
            <Route path="/" element={<Suspense fallback={<Loading />}><Landing /></Suspense>} />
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
              <Route path="attack-paths" element={<Suspense fallback={<Loading />}><AttackPaths /></Suspense>} />
              <Route path="risk-map" element={<Navigate to="../attack-paths" replace />} />
              <Route path="settings" element={<Suspense fallback={<Loading />}><Settings /></Suspense>} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster
          position="bottom-right"
          toastOptions={{
            className: "!rounded-[6px] !border !border-hairline !bg-surface-2 !text-ink !font-sans !text-xs !shadow-[0_12px_32px_rgba(0,0,0,0.5)]",
          }}
        />
      </TooltipRoot>
    </QueryClientProvider>
  );
}
