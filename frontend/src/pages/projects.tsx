/**
 * Projects & targets (spec item 07): project cards/table, search, create
 * project, release labels, archive. Authorised sandbox targets only.
 */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { FolderKanban, Plus, Archive, Globe, Tag, Upload } from "lucide-react";
import { toast } from "sonner";
import { api, isDemoMode, QUERY_KEYS } from "@/services";
import { CommandStrip, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Field, Checkbox } from "@/components/ui/form";
import { Dialog, ConfirmDialog } from "@/components/ui/overlay";
import { Skeleton, DemoTag, SyntheticTag, EmptyState, ErrorPanel } from "@/components/ui/feedback";
import { formatDateTime } from "@/utils/format";
import { targetProblem } from "@/utils/target";
import type { CreateProjectInput, Project } from "@/types";

function NewProjectDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [owner, setOwner] = useState("");
  const [specText, setSpecText] = useState<string | null>(null);
  const [specFilename, setSpecFilename] = useState<string | null>(null);
  const [userA, setUserA] = useState("alice");
  const [passA, setPassA] = useState("alice123");
  const [userB, setUserB] = useState("bob");
  const [passB, setPassB] = useState("bob123");
  const [authConfirmed, setAuthConfirmed] = useState(false);
  const urlError = baseUrl.trim() ? targetProblem(baseUrl) : null;

  const mutation = useMutation({
    mutationFn: (input: CreateProjectInput) => api.createProject(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.projects });
      onOpenChange(false);
      toast.success("Project created");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create project"),
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSpecFilename(file.name);
    file.text().then(setSpecText).catch(() => toast.error("Failed to read file"));
  };

  const valid = name.trim() && baseUrl.trim() && !urlError && authConfirmed;

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Register project" description="Register a new authorised target for security testing." width="max-w-lg">
      <div className="flex flex-col gap-4">
        <Field label="Project name" required htmlFor="proj-name">
          <Input id="proj-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="MerchantPay Portal" />
        </Field>
        <Field label="Target base URL" required htmlFor="proj-url" error={urlError} hint="Loopback targets only (localhost / 127.0.0.1). The backend host allowlist is authoritative.">
          <Input id="proj-url" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="http://localhost:8300" invalid={!!urlError} />
        </Field>
        <Field label="Owner" htmlFor="proj-owner">
          <Input id="proj-owner" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Release Engineering" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Test user A" htmlFor="proj-usera">
            <Input id="proj-usera" value={userA} onChange={(e) => setUserA(e.target.value)} placeholder="alice" />
          </Field>
          <Field label="User A password" htmlFor="proj-passa">
            <Input id="proj-passa" type="password" value={passA} onChange={(e) => setPassA(e.target.value)} />
          </Field>
          <Field label="Test user B" htmlFor="proj-userb">
            <Input id="proj-userb" value={userB} onChange={(e) => setUserB(e.target.value)} placeholder="bob" />
          </Field>
          <Field label="User B password" htmlFor="proj-passb">
            <Input id="proj-passb" type="password" value={passB} onChange={(e) => setPassB(e.target.value)} />
          </Field>
        </div>
        <Field label="OpenAPI spec (optional)" hint={specFilename ?? "JSON or YAML — fetched from the target when omitted"}>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-[3px] border border-hairline bg-surface-1 px-3 py-2 text-xs text-ink-muted transition-colors hover:border-[#33435F]">
            <Upload size={13} aria-hidden /> {specFilename ? "Replace file" : "Upload spec"}
            <input type="file" accept=".json,.yaml,.yml" className="hidden" onChange={handleFileUpload} />
          </label>
        </Field>
        <Checkbox checked={authConfirmed} onCheckedChange={setAuthConfirmed} label="I confirm I am authorised to perform security testing against this target within the specified scope." />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button variant="primary" disabled={!valid} loading={mutation.isPending} onClick={() => mutation.mutate({ name: name.trim(), baseUrl: baseUrl.trim(), owner: owner.trim() || null, credentials: { user_a: { username: userA.trim(), password: passA, transaction_id: 1 }, user_b: { username: userB.trim(), password: passB, transaction_id: 2 } }, specText, specFilename, authorizationConfirmed: authConfirmed })}>
          Create project
        </Button>
      </div>
    </Dialog>
  );
}

function AddReleaseInline({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [version, setVersion] = useState("");
  const mutation = useMutation({
    mutationFn: () => api.addReleaseLabel(projectId, version),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: QUERY_KEYS.projects }); setEditing(false); setVersion(""); toast.success("Release label added"); },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });
  if (!editing) return <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 text-2xs text-accent hover:underline"><Tag size={11} aria-hidden /> Add release</button>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }} className="flex items-center gap-1.5">
      <Input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="v2.4.0" className="h-7 w-28 text-2xs" autoFocus />
      <Button size="sm" variant="primary" type="submit" loading={mutation.isPending} disabled={!version.trim()}>Add</Button>
      <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(false)}>✕</Button>
    </form>
  );
}

export default function ProjectsPage() {
  const demo = isDemoMode();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const projectsQuery = useQuery({ queryKey: QUERY_KEYS.projects, queryFn: () => api.listProjects(), retry: 0 });
  const projects: Project[] = (projectsQuery.data?.projects ?? []).filter((p) => !p.archived);
  const filtered = search.trim() ? projects.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()) || p.targetUrl.toLowerCase().includes(search.toLowerCase())) : projects;

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api.archiveProject(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: QUERY_KEYS.projects }); setArchiveId(null); toast.success("Project archived"); },
  });

  return (
    <div className="flex flex-col">
      <PageHeader
        index="07 / Projects"
        title="Projects & targets"
        description="Registered authorised targets for security testing. Only backend-approved sandbox targets are accepted."
        tag={demo ? <DemoTag /> : undefined}
        actions={<Button variant="primary" magnetic onClick={() => setDialogOpen(true)}><Plus size={13} aria-hidden /> New project</Button>}
      />
      <CommandStrip items={[
        { label: "Active projects", value: projects.length, detail: "Registered authorised targets", tone: "accent" },
        { label: "Visible now", value: filtered.length, detail: search ? `Filtered by “${search}”` : "No search filter applied", tone: "muted" },
        { label: "With releases", value: projects.filter((p) => p.releases.length > 0).length, detail: "Projects carrying release labels", tone: "success" },
        { label: "Mode", value: demo ? "DEMO" : "LIVE", detail: demo ? "Synthetic fixture service" : "Backend project registry", tone: demo ? "medium" : "accent" },
      ]} />
      <div className="px-8 py-4">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search projects…" className="max-w-sm" />
      </div>

      {projectsQuery.isLoading ? (
        <div className="grid gap-4 px-8 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-40 rounded-[4px]" />)}
        </div>
      ) : projectsQuery.isError ? (
        <div className="px-8"><ErrorPanel error={projectsQuery.error} retry={() => projectsQuery.refetch()} context="project list" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={FolderKanban} title="No projects" detail="Register a target to start security testing." action={<Button variant="primary" onClick={() => setDialogOpen(true)}><Plus size={13} aria-hidden /> New project</Button>} />
      ) : (
        <div className="grid gap-4 px-8 pb-8 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p, idx) => (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ type: "spring" as const, stiffness: 350, damping: 25, delay: (idx % 6) * 0.05 }}
              className="flex"
            >
              <Card tone={null} className="flex flex-1 flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-medium text-ink truncate">{p.name}</h3>
                    <p className="font-mono text-2xs text-ink-muted truncate">{p.targetUrl}</p>
                  </div>
                  {p.environment && <span className="chip-tone rounded-[3px] px-1.5 py-0.5 font-mono text-[10px] uppercase text-accent">{p.environment}</span>}
                </div>
                {p.description && <p className="text-2xs text-ink-muted line-clamp-2">{p.description}</p>}
                <div className="flex flex-wrap items-center gap-2">
                  {p.releases.slice(-3).map((r) => (
                    <span key={r.id} className="glass-box inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                      <Tag size={9} aria-hidden />{r.version}
                    </span>
                  ))}
                  <AddReleaseInline projectId={p.id} />
                </div>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-hairline pt-3">
                  <span className="font-mono text-[10px] text-ink-muted tnum">{p.owner ?? "No owner"} · {formatDateTime(p.createdAt)}</span>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => navigate(`/app/scans/new?project=${p.id}`)}><Globe size={11} aria-hidden /> Scan</Button>
                    <Button size="sm" variant="ghost" onClick={() => setArchiveId(p.id)}><Archive size={11} aria-hidden /></Button>
                  </div>
                </div>
                {demo && <SyntheticTag className="self-start" />}
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <NewProjectDialog open={dialogOpen} onOpenChange={setDialogOpen} />
      <ConfirmDialog
        open={!!archiveId}
        onOpenChange={() => setArchiveId(null)}
        title="Archive project"
        body="Archived projects are hidden from the workspace. Scan history is preserved."
        confirmLabel="Archive"
        danger
        onConfirm={() => archiveId && archiveMutation.mutate(archiveId)}
        busy={archiveMutation.isPending}
      />
    </div>
  );
}
