/**
 * Scan configuration wizard (spec item 08): project → release → scope →
 * profile → modules → review & confirm. Animated step transitions.
 */
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ArrowLeft, ArrowRight, Play,
} from "lucide-react";
import { api, isDemoMode, QUERY_KEYS } from "@/services";
import { Breadcrumbs, CommandStrip, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Checkbox, type SelectOption } from "@/components/ui/form";
import { DemoTag, SyntheticTag, Notice } from "@/components/ui/feedback";
import { cn } from "@/utils/cn";
import { spring, reducedTransition } from "@/utils/motion";
import { SCAN_MODULES, type ModuleInfo } from "@/data/catalog";
import { Tooltip } from "@/components/ui/overlay";
import { PlanReview } from "@/components/security/plan-review";
import type { CreateScanInput, ScanModule, ScanProfile, Project } from "@/types";

const STEPS = ["Project", "Scope & profile", "Modules", "Review & confirm"] as const;
type StepIndex = 0 | 1 | 2 | 3;

const PROFILES: { value: ScanProfile; label: string; hint: string }[] = [
  { value: "quick", label: "Quick", hint: "Baseline tests only (~30s)" },
  { value: "full", label: "Full", hint: "All available templates" },
  { value: "api", label: "API", hint: "API module templates only" },
  { value: "retest", label: "Retest", hint: "Rerun against a fixed build (requires baseline)" },
];

function StepIndicator({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-1" aria-label={`Step ${current + 1} of ${total}`}>
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className={cn(
            "h-1 rounded-full transition-all duration-300",
            i === current ? "w-6 bg-accent" : i < current ? "w-3 bg-accent/40" : "w-3 bg-hairline",
          )}
        />
      ))}
    </div>
  );
}

export default function NewScanPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const demo = isDemoMode();
  const queryClient = useQueryClient();
  const reduced = useReducedMotion();

  const [step, setStep] = useState<StepIndex>(0);
  const [projectId, setProjectId] = useState(params.get("project") ?? "");
  const [profile, setProfile] = useState<ScanProfile>("full");
  const [modules, setModules] = useState<ScanModule[]>(["web", "api"]);
  const [timeout, setTimeout_] = useState(120);
  const [baselineScanId, setBaselineScanId] = useState<string | null>(params.get("baseline") ?? null);
  const [authConfirmed, setAuthConfirmed] = useState(false);

  const projectsQuery = useQuery({ queryKey: QUERY_KEYS.projects, queryFn: () => api.listProjects(), retry: 0 });
  const projects: Project[] = projectsQuery.data?.projects.filter((p) => !p.archived) ?? [];
  const selectedProject = projects.find((p) => p.id === projectId);
  const selectedRelease = selectedProject?.releases[0];
  const releaseId = selectedRelease?.id ?? "";

  const scansQuery = useQuery({ queryKey: QUERY_KEYS.scans, queryFn: () => api.listScans(), retry: 0, enabled: profile === "retest" });
  const completedScans = (scansQuery.data ?? []).filter((s) => s.status === "completed");

  const planQuery = useQuery({
    queryKey: ["project-plan", projectId] as const,
    queryFn: () => api.createPlan(projectId),
    enabled: step === 3 && !!projectId,
    retry: 0,
  });

  const projectOptions: SelectOption[] = projects.map((p) => ({ value: p.id, label: p.name, hint: p.targetUrl }));
  const baselineOptions: SelectOption[] = completedScans.map((s) => ({ value: s.id, label: `${s.id} · ${s.releaseVersion ?? "unlabelled"}` }));

  const toggleModule = (m: ScanModule) => setModules((prev) => prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]);

  const mutation = useMutation({
    mutationFn: (input: CreateScanInput) => api.createScan(input),
    onSuccess: (scan) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.scans });
      toast.success(`Scan ${scan.id} started`);
      navigate(`/app/scans/${scan.id}`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to start scan"),
  });

  const canProceed = [
    !!projectId,
    profile,
    modules.length > 0,
    authConfirmed,
  ];

  const submit = () => {
    mutation.mutate({
      projectId,
      releaseId,
      profile,
      modules,
      timeoutSeconds: timeout,
      authorizationConfirmed: authConfirmed,
      baselineScanId: profile === "retest" ? baselineScanId : null,
      credentialRef: demo ? "merchant_normal" : null,
      credentials: null,
    });
  };

  const stepContent = [
    // Step 0: Project
    <div key="0" className="flex flex-col gap-5">
      <Field label="Project" required>
        <Select value={projectId || null} onValueChange={setProjectId} options={projectOptions} placeholder="Select project…" ariaLabel="Select project" />
      </Field>
      {selectedProject && (
        <>
          <div className="rounded-[4px] border border-hairline bg-surface-1 px-4 py-3">
            <span className="micro-label">Target</span>
            <p className="mt-1 font-mono text-xs text-ink">{selectedProject.targetUrl}</p>
            <p className="mt-0.5 text-2xs text-ink-muted">{selectedProject.environment ?? "unknown"} environment</p>
          </div>
        </>
      )}
    </div>,

    // Step 1: Scope & Profile
    <div key="1" className="flex flex-col gap-5">
      <Field label="Testing profile" required>
        <div className="grid gap-2 sm:grid-cols-2">
          {PROFILES.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => setProfile(p.value)}
              className={cn(
                "flex flex-col rounded-[4px] border px-4 py-3 text-left transition-colors",
                profile === p.value ? "border-accent/50 bg-accent/10" : "border-hairline bg-surface-1 hover:border-[#33435F]",
              )}
            >
              <span className="font-display text-xs font-medium text-ink">{p.label}</span>
              <span className="mt-0.5 text-2xs text-ink-muted">{p.hint}</span>
            </button>
          ))}
        </div>
      </Field>
      {profile === "retest" && (
        <Field label="Baseline scan" required hint="Select the scan this retest is compared against.">
          <Select value={baselineScanId} onValueChange={setBaselineScanId} options={baselineOptions} placeholder="Select baseline…" ariaLabel="Baseline scan" />
        </Field>
      )}
      <Field label="Timeout (seconds)" hint="Maximum scan duration before automatic cancellation.">
        <Input type="number" min={30} max={600} value={timeout} onChange={(e) => setTimeout_(Number(e.target.value))} className="w-32" />
      </Field>
    </div>,

    // Step 2: Modules
    <div key="2" className="flex flex-col gap-3">
      {SCAN_MODULES.map((m: ModuleInfo) => {
        const checked = modules.includes(m.id);
        const content = (
          <Checkbox
            key={m.id}
            checked={checked && m.available}
            onCheckedChange={() => m.available && toggleModule(m.id)}
            disabled={!m.available}
            label={
              <div className="flex flex-col">
                <span className={cn("text-xs", !m.available && "opacity-50")}>{m.name}</span>
                <span className="text-2xs text-ink-muted">{m.description}</span>
              </div>
            }
          />
        );
        return m.available ? content : <Tooltip key={m.id} content={m.description} side="right">{content}</Tooltip>;
      })}
    </div>,

    // Step 3: Review & Confirm
    <div key="3" className="flex flex-col gap-4">
      <div className="rounded-[4px] border border-hairline bg-surface-1 px-4 py-3">
        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <div><span className="micro-label">Project</span><p className="mt-1 text-ink">{selectedProject?.name ?? projectId}</p></div>
          <div><span className="micro-label">Target</span><p className="mt-1 font-mono text-2xs text-ink">{selectedProject?.targetUrl ?? "—"}</p></div>
          <div><span className="micro-label">Profile</span><p className="mt-1 text-ink">{profile}</p></div>
          <div><span className="micro-label">Modules</span><p className="mt-1 text-ink">{modules.join(", ")}</p></div>
          <div><span className="micro-label">Timeout</span><p className="mt-1 text-ink">{timeout}s</p></div>
          {baselineScanId && <div><span className="micro-label">Baseline</span><p className="mt-1 font-mono text-2xs text-ink">{baselineScanId}</p></div>}
        </div>
      </div>
      <Notice tone="warn">
        <p className="font-medium text-ink">Authorisation acknowledgement</p>
        <p className="mt-1 text-ink-muted">You are requesting an active security test against an authorised sandbox target. The scan will send non-destructive probes and log all activity. Test credentials are referenced by name only and are never stored client-side.</p>
      </Notice>
      <Checkbox
        checked={authConfirmed}
        onCheckedChange={setAuthConfirmed}
        label="I confirm I am authorised to perform this security test within the specified scope and I understand the scan will send active probes to the target."
      />
      <PlanReview
        plan={planQuery.data ?? null}
        loading={planQuery.isLoading}
        error={planQuery.isError ? (planQuery.error instanceof Error ? planQuery.error.message : "Failed to generate plan") : null}
        starting={mutation.isPending}
        authConfirmed={authConfirmed}
        onStartScan={submit}
      />
      {demo && <SyntheticTag />}
    </div>,
  ];

  return (
    <div className="flex flex-col">
      <Breadcrumbs items={[{ label: "Scans", to: "/app/scans" }, { label: "New scan" }]} />
      <PageHeader
        index="08 / Configure"
        title="New scan"
        description={STEPS[step]}
        tag={demo ? <DemoTag /> : undefined}
      />

      <div className="mx-auto w-full max-w-2xl px-8 py-6">
        <StepIndicator current={step} total={STEPS.length} />

        <div className="mt-6 min-h-[280px]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: -20 }}
              transition={reduced ? reducedTransition : spring.snappy}
            >
              <CommandStrip items={[
        { label: "Selected target", value: selectedProject?.name ?? "None", detail: selectedProject?.targetUrl ?? "Choose an authorised project", tone: selectedProject ? "accent" : "medium" },
        { label: "Profile", value: profile.toUpperCase(), detail: `${modules.length} modules selected`, tone: "muted" },
        { label: "Safety gate", value: authConfirmed ? "CONFIRMED" : "REQUIRED", detail: "Authorisation must be confirmed before launch", tone: authConfirmed ? "success" : "critical" },
        { label: "Plan state", value: planQuery.data ? planQuery.data.source.toUpperCase() : "PENDING", detail: planQuery.data ? `${planQuery.data.tests.length} planned tests` : "Plan loads after project selection", tone: "accent" },
      ]} />
      {stepContent[step]}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mt-8 flex items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => step > 0 ? setStep((step - 1) as StepIndex) : navigate("/app/scans")} disabled={mutation.isPending}>
            <ArrowLeft size={13} aria-hidden /> {step === 0 ? "Cancel" : "Back"}
          </Button>
          {step < 3 ? (
            <Button variant="primary" onClick={() => setStep((step + 1) as StepIndex)} disabled={!canProceed[step]}>
              Next <ArrowRight size={13} aria-hidden />
            </Button>
          ) : (
            <Button variant="primary" magnetic onClick={submit} loading={mutation.isPending} disabled={!authConfirmed}>
              <Play size={13} aria-hidden /> Start scan
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
