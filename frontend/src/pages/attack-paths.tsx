/**
 * Attack Path Mapping: interactive graph of evidence-backed attack scenarios.
 * Nodes and edges come from the backend attack-path engine; confirmed
 * vulnerabilities are separated from potential multi-step chains.
 */
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, Maximize2, Minus, Plus, RotateCcw, ShieldAlert } from "lucide-react";
import { api, QUERY_KEYS } from "@/services";
import { useSelectedScan } from "@/hooks/use-scans";
import { CommandStrip, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Select, Input } from "@/components/ui/form";
import { Notice, Skeleton } from "@/components/ui/feedback";
import type { AttackPath, AttackPathNode } from "@/types";

const NODE_COLORS: Record<AttackPathNode["kind"], string> = {
  entry: "#64748b",
  endpoint: "#2563eb",
  vulnerability: "#dc2626",
  resource: "#d97706",
  impact: "#7f1d1d",
};

function shortLabel(label: string, max = 34): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function AttackPathsPage() {
  const { scanId, setScanId, scans } = useSelectedScan();
  const [severity, setSeverity] = useState("");
  const [endpointQuery, setEndpointQuery] = useState("");
  const [selectedPathId, setSelectedPathId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const query = useQuery({
    queryKey: QUERY_KEYS.attackPaths(scanId ?? "none"),
    queryFn: () => api.getAttackPaths(scanId!),
    enabled: !!scanId,
    retry: 0,
  });
  const payload = query.data;

  const filteredPaths = useMemo(() => {
    const paths = payload?.paths ?? [];
    return paths.filter((path) => {
      if (severity && path.riskLevel !== severity) return false;
      if (endpointQuery && !path.endpoints.some((e) => e.toLowerCase().includes(endpointQuery.toLowerCase()))) return false;
      return true;
    });
  }, [payload, severity, endpointQuery]);

  const selectedPath: AttackPath | null =
    filteredPaths.find((p) => p.id === selectedPathId) ?? filteredPaths[0] ?? null;
  const visibleNodeIds = useMemo(() => new Set(selectedPath?.nodeIds ?? []), [selectedPath]);
  const visibleEdgeIds = useMemo(() => new Set(selectedPath?.edgeIds ?? []), [selectedPath]);
  const nodes = (payload?.nodes ?? []).filter((n) => visibleNodeIds.size === 0 || visibleNodeIds.has(n.id));
  const edges = (payload?.edges ?? []).filter((e) => visibleEdgeIds.size === 0 || visibleEdgeIds.has(e.id));
  const nodeById = new Map((payload?.nodes ?? []).map((n) => [n.id, n]));
  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) : null;
  const height = Math.max(420, ...nodes.map((n) => n.y + 90));

  const resetGraph = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setSelectedNodeId(null);
  };

  const exportSvg = () => {
    if (!svgRef.current) return;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    downloadBlob(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }), `assurix-attack-paths-${scanId}.svg`);
  };

  const exportPng = () => {
    if (!svgRef.current) return;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const svgText = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = Math.round((height / 1050) * 1200);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#0b1220";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => blob && downloadBlob(blob, `assurix-attack-paths-${scanId}.png`));
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        index="Attack Paths"
        title="Attack path mapping"
        description="Evidence-backed attack scenarios generated from failed findings. Confirmed vulnerabilities are separated from potential chains."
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
          </div>
        }
      />

      <CommandStrip items={[
        { label: "Paths", value: filteredPaths.length, detail: `${payload?.paths.length ?? 0} generated for selected scan`, tone: "accent" },
        { label: "Nodes", value: nodes.length, detail: selectedPath ? "Filtered to selected path" : "All path nodes visible", tone: "muted" },
        { label: "Selected path", value: selectedPath?.id ?? "None", detail: selectedPath ? selectedPath.name : "Select a path to inspect evidence", tone: selectedPath ? "success" : "medium" },
        { label: "Graph zoom", value: `${Math.round(scale * 100)}%`, detail: "Pan, zoom, and inspect nodes", tone: "accent" },
      ]} />
      <div className="mx-8 my-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="product-panel p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Select
              value={severity || null}
              onValueChange={setSeverity}
              options={[
                { value: "", label: "All severities" },
                { value: "Critical", label: "Critical" },
                { value: "High", label: "High" },
                { value: "Medium", label: "Medium" },
                { value: "Low", label: "Low" },
              ]}
              className="w-44"
              ariaLabel="Filter by severity"
            />
            <Input value={endpointQuery} onChange={(e) => setEndpointQuery(e.target.value)} placeholder="Filter endpoint…" className="w-56" />
            <div className="ml-auto flex items-center gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => setScale((s) => Math.min(2.2, s + 0.15))}><Plus size={12} /> Zoom</Button>
              <Button variant="secondary" size="sm" onClick={() => setScale((s) => Math.max(0.45, s - 0.15))}><Minus size={12} /> Out</Button>
              <Button variant="secondary" size="sm" onClick={resetGraph}><RotateCcw size={12} /> Reset</Button>
              <Button variant="secondary" size="sm" onClick={exportSvg}><Download size={12} /> SVG</Button>
              <Button variant="secondary" size="sm" onClick={exportPng}><Download size={12} /> PNG</Button>
            </div>
          </div>

          {query.isLoading ? (
            <Skeleton className="h-[520px]" />
          ) : query.isError ? (
            <Notice tone="warn">Attack paths could not be loaded for this scan.</Notice>
          ) : !payload || payload.paths.length === 0 ? (
            <Notice tone="info">No supported attack paths were generated. ASSURIX only creates paths from failed findings with stored evidence.</Notice>
          ) : filteredPaths.length === 0 ? (
            <Notice tone="info">No attack paths match the current filters.</Notice>
          ) : (
            <div className="overflow-hidden rounded-xl border border-hairline bg-canvas/70">
              <svg
                ref={svgRef}
                viewBox={`0 0 1050 ${height}`}
                className="h-[560px] w-full cursor-grab active:cursor-grabbing"
                role="img"
                aria-label="Attack path graph"
                onPointerDown={(e) => {
                  drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
                }}
                onPointerMove={(e) => {
                  if (!drag.current) return;
                  setOffset({ x: drag.current.ox + e.clientX - drag.current.x, y: drag.current.oy + e.clientY - drag.current.y });
                }}
                onPointerUp={() => { drag.current = null; }}
                onPointerLeave={() => { drag.current = null; }}
              >
                <defs>
                  <marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0,0 L8,4 L0,8 z" fill="#94a3b8" />
                  </marker>
                </defs>
                <rect width="1050" height={height} fill="#0b1220" />
                <g transform={`translate(${offset.x} ${offset.y}) scale(${scale})`}>
                  {edges.map((edge) => {
                    const source = nodeById.get(edge.source);
                    const target = nodeById.get(edge.target);
                    if (!source || !target) return null;
                    const highlighted = selectedPath?.edgeIds.includes(edge.id);
                    return (
                      <g key={edge.id} opacity={highlighted ? 1 : 0.35}>
                        <line x1={source.x + 92} y1={source.y + 24} x2={target.x - 8} y2={target.y + 24} stroke={highlighted ? "#22d3ee" : "#64748b"} strokeWidth={highlighted ? 2.4 : 1.4} markerEnd="url(#arrow)" />
                        <text x={(source.x + target.x) / 2 + 42} y={(source.y + target.y) / 2 + 18} fill="#cbd5e1" fontSize="10" textAnchor="middle">{edge.label}</text>
                      </g>
                    );
                  })}
                  {nodes.map((node) => {
                    const selected = selectedNodeId === node.id;
                    return (
                      <g key={node.id} transform={`translate(${node.x} ${node.y})`} onClick={() => setSelectedNodeId(node.id)} className="cursor-pointer">
                        <rect width="184" height="52" rx="10" fill="#111827" stroke={selected ? "#22d3ee" : NODE_COLORS[node.kind]} strokeWidth={selected ? 2.4 : 1.4} />
                        <circle cx="14" cy="14" r="5" fill={NODE_COLORS[node.kind]} />
                        <text x="26" y="18" fill="#f8fafc" fontSize="11" fontWeight="700">{shortLabel(node.label, 25)}</text>
                        <text x="12" y="38" fill="#94a3b8" fontSize="9">{node.kind}{node.severity ? ` · ${node.severity}` : ""}{node.findingId ? ` · ${node.findingId}` : ""}</text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>
          )}

          {payload && (
            <p className="mt-3 text-2xs leading-relaxed text-ink-muted">
              {payload.summary.note} Highest risk: <span className="text-ink">{payload.summary.highestRisk}</span> · Paths: {payload.summary.totalPaths} · Potential chains: {payload.summary.potentialPaths}
            </p>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <section className="product-panel p-4">
            <h2 className="micro-label mb-3">Attack scenarios</h2>
            <div className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
              {filteredPaths.map((path) => (
                <button
                  key={path.id}
                  type="button"
                  onClick={() => {
                    setSelectedPathId(path.id);
                    setSelectedNodeId(null);
                  }}
                  className={`rounded-xl border px-3 py-2.5 text-left ${selectedPath?.id === path.id ? "border-accent/50 bg-accent/10" : "border-hairline bg-surface-1"}`}
                >
                  <span className="flex items-center gap-2 text-xs font-medium text-ink">
                    <ShieldAlert size={13} className="text-critical" aria-hidden /> {path.name}
                  </span>
                  <span className="mt-1 block font-mono text-[10px] uppercase tracking-wide text-ink-muted">
                    {path.riskLevel} · {path.riskScore}/100 · {path.status === "potential" ? "Potential chain" : "Confirmed components"}
                  </span>
                </button>
              ))}
              {filteredPaths.length === 0 && <p className="text-2xs text-ink-muted">No scenarios to display.</p>}
            </div>
          </section>

          {selectedPath && (
            <section className="product-panel p-4 text-xs leading-relaxed">
              <h2 className="micro-label mb-2">Path explanation</h2>
              <p className="font-medium text-ink">{selectedPath.name}</p>
              <dl className="mt-3 space-y-2 text-ink-muted">
                <div><dt className="micro-label">Starting point</dt><dd>{selectedPath.startingPoint}</dd></div>
                <div><dt className="micro-label">Risk</dt><dd>{selectedPath.riskLevel} ({selectedPath.riskScore}/100), likelihood {selectedPath.likelihood}, confidence {selectedPath.confidence}</dd></div>
                <div><dt className="micro-label">Endpoints</dt><dd className="font-mono text-2xs">{selectedPath.endpoints.join(", ")}</dd></div>
                <div><dt className="micro-label">Preconditions</dt><dd>{selectedPath.preconditions.join(" ")}</dd></div>
                <div><dt className="micro-label">Business impact</dt><dd>{selectedPath.impact}</dd></div>
                <div><dt className="micro-label">Validation</dt><dd>{selectedPath.validationNote}</dd></div>
              </dl>
              <h3 className="micro-label mt-4 mb-1.5">Step sequence</h3>
              <ol className="list-decimal space-y-1 pl-4 text-ink-muted">
                {selectedPath.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
              <h3 className="micro-label mt-4 mb-1.5">Supporting evidence</h3>
              <ul className="space-y-1 text-ink-muted">
                {selectedPath.evidence.map((item) => <li key={item}>{item}</li>)}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                {selectedPath.findingIds.map((id) => (
                  <Link key={id} to={`/app/findings?scan=${scanId}&finding=${id}`} className="rounded border border-hairline px-2 py-1 font-mono text-[10px] text-accent hover:underline">
                    {id}
                  </Link>
                ))}
              </div>
              <h3 className="micro-label mt-4 mb-1.5">Risk reasoning</h3>
              <ul className="space-y-1 text-ink-muted">
                {selectedPath.riskReasoning.map((item) => <li key={item}>• {item}</li>)}
              </ul>
              <h3 className="micro-label mt-4 mb-1.5">Remediation</h3>
              <p className="text-ink-muted">{selectedPath.remediation}</p>
            </section>
          )}

          {selectedNode && (
            <section className="product-panel p-4 text-xs leading-relaxed">
              <h2 className="micro-label mb-2">Selected node</h2>
              <p className="font-medium text-ink">{selectedNode.label}</p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-wide text-ink-muted">{selectedNode.kind}{selectedNode.severity ? ` · ${selectedNode.severity}` : ""}</p>
              {selectedNode.endpoint && <p className="mt-2 font-mono text-2xs text-ink-muted">{selectedNode.endpoint}</p>}
              {selectedNode.detail && <p className="mt-2 text-ink-muted">{selectedNode.detail}</p>}
              {selectedNode.findingId && (
                <Link to={`/app/findings?scan=${scanId}&finding=${selectedNode.findingId}`} className="mt-3 inline-flex items-center gap-1 text-accent hover:underline">
                  Open finding {selectedNode.findingId} <Maximize2 size={11} aria-hidden />
                </Link>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
