/**
 * Explicit "Planned" page — real layout with an honest state (spec §6:
 * zero blank placeholders; not-yet-available features render an explicit
 * Planned state).
 */
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Construction, Copy, LayoutDashboard, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "./page";
import { PlannedBanner } from "./feedback";
import { Button } from "./button";

export function PlannedPage({
  title,
  index,
  what,
  priority,
}: {
  title: string;
  index: string;
  what: string;
  priority: "P1" | "P2";
}) {
  const navigate = useNavigate();

  const handleCopySpec = () => {
    navigator.clipboard.writeText(`${title} (${priority}): ${what}`);
    toast.success(`Copied specification details for ${title} to clipboard.`);
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        index={index}
        title={title}
        description={what}
        tag={<span className="font-mono text-2xs text-ink-muted">{priority} · Planned Milestone</span>}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
              <ArrowLeft size={13} aria-hidden /> Back
            </Button>
            <Button variant="secondary" size="sm" onClick={handleCopySpec}>
              <Copy size={13} aria-hidden /> Copy spec
            </Button>
          </div>
        }
      />
      <div className="px-8 pb-12 pt-4">
        <div className="surface-card rounded-[4px]">
          <div className="flex flex-col items-center gap-4 px-6 py-14 text-center">
            <div className="rounded-[6px] border border-hairline bg-surface-1 p-3">
              <Construction size={24} className="text-medium" aria-hidden />
            </div>
            <div className="space-y-1">
              <p className="font-display text-lg font-medium text-ink">Planned Feature Specification</p>
              <p className="max-w-xl text-xs leading-relaxed text-ink-muted">{what}</p>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <Button variant="primary" size="md" onClick={() => navigate("/app/overview")}>
                <LayoutDashboard size={13} aria-hidden /> Return to Overview
              </Button>
              <Button variant="secondary" size="md" onClick={() => navigate("/app/scans/new")}>
                <Plus size={13} aria-hidden /> Start Authorized Scan
              </Button>
              <Button variant="secondary" size="md" onClick={() => navigate("/app/release-gate")}>
                <ShieldCheck size={13} aria-hidden /> View Release Gate
              </Button>
            </div>
          </div>
        </div>
        <div className="mt-4">
          <PlannedBanner what="Backend service contract for this surface is pending final schema verification. In accordance with the Truth Principle, simulated mocks are not presented as active functionality." />
        </div>
      </div>
    </div>
  );
}
