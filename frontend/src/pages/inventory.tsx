/**
 * API Inventory (spec item 15).
 * Endpoint table with methods, auth requirements, roles, schema validation,
 * linked findings, and OpenAPI viewer.
 * Explicitly distinguishes documented routes from observed/unmapped routes (API9).
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { useSelectedScan, useScanInventory } from "@/hooks/use-scans";
import { PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/table";
import { StatusChip } from "@/components/ui/display";
import { Select, Input } from "@/components/ui/form";
import { Drawer } from "@/components/ui/overlay";
import { DemoTag } from "@/components/ui/feedback";
import { downloadJson } from "@/utils/download";
import { cn } from "@/utils/cn";
import type { ApiEndpoint } from "@/types";

const METHOD_COLORS: Record<string, string> = {
  GET: "text-accent border-accent/30 bg-accent/10",
  POST: "text-success border-success/30 bg-success/10",
  PUT: "text-medium border-medium/30 bg-medium/10",
  PATCH: "text-high border-high/30 bg-high/10",
  DELETE: "text-critical border-critical/30 bg-critical/10",
};

export default function InventoryPage() {
  const { scanId, setScanId, scans } = useSelectedScan();
  const inventoryQuery = useScanInventory(scanId);
  const inventory = inventoryQuery.data ?? [];

  const [selectedEndpoint, setSelectedEndpoint] = useState<ApiEndpoint | null>(null);
  const [methodFilter, setMethodFilter] = useState<string>("");
  const [docFilter, setDocFilter] = useState<string>("");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    return inventory.filter((ep) => {
      if (methodFilter && ep.method !== methodFilter) return false;
      if (docFilter === "doc" && !ep.documented) return false;
      if (docFilter === "obs" && ep.documented) return false;
      if (search) {
        const q = search.toLowerCase();
        return ep.path.toLowerCase().includes(q) || ep.method.toLowerCase().includes(q);
      }
      return true;
    });
  }, [inventory, methodFilter, docFilter, search]);

  const documentedCount = inventory.filter((e) => e.documented).length;
  const observedOnlyCount = inventory.filter((e) => !e.documented).length;

  const columns: Column<ApiEndpoint>[] = [
    {
      key: "method",
      header: "Method",
      render: (ep) => (
        <span
          className={cn(
            "rounded-[3px] border px-2 py-0.5 font-mono text-[10px] font-bold uppercase",
            METHOD_COLORS[ep.method] ?? "text-ink border-hairline"
          )}
        >
          {ep.method}
        </span>
      ),
      sortValue: (ep) => ep.method,
    },
    {
      key: "path",
      header: "Path",
      render: (ep) => (
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-ink">{ep.path}</span>
          {!ep.documented && (
            <span className="rounded bg-critical/15 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wide text-critical border border-critical/30">
              Undocumented (Observed)
            </span>
          )}
        </div>
      ),
      sortValue: (ep) => ep.path,
    },
    {
      key: "auth",
      header: "Auth Required",
      render: (ep) => (
        <span className="font-mono text-2xs text-ink-muted">
          {ep.requiresAuth === true ? "Bearer token" : ep.requiresAuth === false ? "None (Public)" : "—"}
        </span>
      ),
    },
    {
      key: "roles",
      header: "Required Roles",
      render: (ep) => (
        <span className="font-mono text-2xs text-ink-muted">
          {ep.roles ?? "—"}
        </span>
      ),
    },
    {
      key: "schema",
      header: "Schema Validated",
      render: (ep) => (
        <span className="font-mono text-2xs">
          {ep.schemaValidated === true ? (
            <span className="text-success">Yes (Strict)</span>
          ) : ep.schemaValidated === false ? (
            <span className="text-critical">No (Mass Assign)</span>
          ) : (
            <span className="text-ink-muted">—</span>
          )}
        </span>
      ),
    },
    {
      key: "status",
      header: "Test Status",
      render: (ep) => <StatusChip status={ep.checkStatus} size="sm" />,
      sortValue: (ep) => ep.checkStatus,
    },
    {
      key: "findings",
      header: "Findings",
      render: (ep) => (
        <span className="font-mono text-2xs text-ink">
          {ep.linkedFindingIds.length > 0 ? (
            <span className="text-critical font-bold">{ep.linkedFindingIds.length}</span>
          ) : (
            <span className="text-ink-muted">0</span>
          )}
        </span>
      ),
      align: "right",
    },
  ];

  const handleExportOpenApi = () => {
    if (inventory.length === 0) {
      toast.error("No inventory endpoints loaded.");
      return;
    }
    const pathsObj: Record<string, Record<string, unknown>> = {};
    inventory.forEach((ep) => {
      if (!pathsObj[ep.path]) pathsObj[ep.path] = {};
      pathsObj[ep.path][ep.method.toLowerCase()] = {
        summary: `Endpoint ${ep.path}`,
        security: ep.requiresAuth ? [{ BearerAuth: [] }] : [],
        responses: {
          "200": { description: "Successful response" },
        },
        "x-assurix-documented": ep.documented,
        "x-assurix-findings": ep.linkedFindingIds,
      };
    });

    const openApiDoc = {
      openapi: "3.0.3",
      info: {
        title: "MerchantPay Payment Gateway API",
        version: "1.4.2",
        description: "Synthesized API inventory generated by ASSURIX forensic release engine.",
      },
      paths: pathsObj,
    };

    downloadJson(`merchantpay-openapi-3.0-${scanId}.json`, openApiDoc);
    toast.success("Synthesized OpenAPI 3.0 specification exported.");
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        index="15 / Intelligence"
        title="API inventory"
        description="Observed and documented attack surface mapping with authorization and schema enforcement status."
        tag={<DemoTag />}
        actions={
          <div className="flex items-center gap-2">
            <span className="text-2xs text-ink-muted">Scan:</span>
            <Select
              value={scanId}
              onValueChange={setScanId}
              options={scans.map((s) => ({ value: s.id, label: `${s.id} · ${s.releaseVersion}` }))}
              className="w-48"
              ariaLabel="Select scan"
            />
            <Button variant="secondary" size="md" onClick={handleExportOpenApi}>
              <Download size={13} /> Export OpenAPI 3.0
            </Button>
          </div>
        }
      />

      {/* Surface metric strip */}
      <section className="grid grid-cols-2 border-b border-hairline md:grid-cols-4 bg-surface-1/30">
        <div className="flex flex-col gap-1 border-r border-hairline px-6 py-4">
          <span className="micro-label">Total Endpoints</span>
          <span className="font-display text-3xl font-bold tnum text-ink">{inventory.length}</span>
          <span className="text-2xs text-ink-muted">Active surface</span>
        </div>
        <div className="flex flex-col gap-1 border-r border-hairline px-6 py-4">
          <span className="micro-label">Documented (Spec)</span>
          <span className="font-display text-3xl font-bold tnum text-accent">{documentedCount}</span>
          <span className="text-2xs text-ink-muted">In OpenAPI 3.0 catalog</span>
        </div>
        <div className="flex flex-col gap-1 border-r border-hairline px-6 py-4">
          <span className="micro-label">Observed Only (Shadow)</span>
          <span className="font-display text-3xl font-bold tnum text-critical">{observedOnlyCount}</span>
          <span className="text-2xs text-critical">Missing from OpenAPI (API9)</span>
        </div>
        <div className="flex flex-col gap-1 px-6 py-4">
          <span className="micro-label">Vulnerable Endpoints</span>
          <span className="font-display text-3xl font-bold tnum text-high">
            {inventory.filter((e) => e.linkedFindingIds.length > 0).length}
          </span>
          <span className="text-2xs text-ink-muted">Linked to failed checks</span>
        </div>
      </section>

      {/* Filters */}
      <div className="glass-card mx-8 my-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search path or method…"
            className="w-64"
          />
          <Select
            value={methodFilter || null}
            onValueChange={setMethodFilter}
            options={[
              { value: "", label: "All methods" },
              { value: "GET", label: "GET" },
              { value: "POST", label: "POST" },
              { value: "PUT", label: "PUT" },
              { value: "PATCH", label: "PATCH" },
              { value: "DELETE", label: "DELETE" },
            ]}
            className="w-36"
            ariaLabel="Filter method"
          />
          <Select
            value={docFilter || null}
            onValueChange={setDocFilter}
            options={[
              { value: "", label: "All sources" },
              { value: "doc", label: "Documented only" },
              { value: "obs", label: "Observed only" },
            ]}
            className="w-40"
            ariaLabel="Filter source"
          />
        </div>
      </div>

      <div className="glass-card mx-8 mb-8 rounded-2xl overflow-hidden p-2">
        <DataTable
          data={filtered}
          columns={columns}
          rowKey={(e) => `${e.method}-${e.path}`}
          onRowClick={(ep) => setSelectedEndpoint(ep)}
          loading={inventoryQuery.isLoading}
          error={inventoryQuery.error}
          emptyTitle="No endpoints match your filters"
          emptyDetail="Try resetting search or method filters."
          urlKey="inventory"
          ariaLabel="API Inventory Table"
          pageSize={15}
        />
      </div>

      {/* Endpoint Details Drawer */}
      <Drawer
        open={!!selectedEndpoint}
        onOpenChange={(open) => !open && setSelectedEndpoint(null)}
        title={
          selectedEndpoint ? (
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "rounded px-2 py-0.5 font-mono text-xs uppercase font-bold",
                  METHOD_COLORS[selectedEndpoint.method] ?? "text-ink"
                )}
              >
                {selectedEndpoint.method}
              </span>
              <span className="font-mono text-sm">{selectedEndpoint.path}</span>
            </div>
          ) : ""
        }
        subtitle={selectedEndpoint?.documented ? "Documented in OpenAPI contract" : "Shadow / Undocumented endpoint discovered by scanner"}
        width="max-w-xl"
      >
        {selectedEndpoint && (
          <div className="space-y-6 p-6 text-xs">
            <div className="grid grid-cols-2 gap-4 rounded-[4px] border border-hairline bg-surface-1 p-4 font-mono">
              <div>
                <span className="micro-label">Authentication</span>
                <p className="mt-1 text-ink">{selectedEndpoint.requiresAuth ? "Required" : "Public"}</p>
              </div>
              <div>
                <span className="micro-label">Role Check</span>
                <p className="mt-1 text-ink">{selectedEndpoint.roles ?? "None / Default"}</p>
              </div>
              <div>
                <span className="micro-label">Last Probe Status</span>
                <p className="mt-1 text-ink">HTTP {selectedEndpoint.responseStatus ?? "—"}</p>
              </div>
              <div>
                <span className="micro-label">Schema Validation</span>
                <p className="mt-1 text-ink">{selectedEndpoint.schemaValidated ? "Enforced" : "Permissive / Unverified"}</p>
              </div>
            </div>

            <div>
              <h4 className="micro-label mb-2">Linked Security Findings</h4>
              {selectedEndpoint.linkedFindingIds.length === 0 ? (
                <p className="text-2xs text-ink-muted">No security findings triggered on this endpoint.</p>
              ) : (
                <ul className="space-y-2">
                  {selectedEndpoint.linkedFindingIds.map((fid) => (
                    <li key={fid} className="flex items-center justify-between rounded border border-hairline bg-surface-2 p-3 font-mono">
                      <span className="text-accent">{fid}</span>
                      <Link
                        to={`/app/findings?finding=${fid}`}
                        className="text-2xs text-accent underline hover:text-ink"
                      >
                        Inspect details →
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
