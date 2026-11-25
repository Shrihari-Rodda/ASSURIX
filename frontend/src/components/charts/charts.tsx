/**
 * Charts (spec item 05: custom colours and tooltips — never Recharts
 * defaults). Recharts is lazy-chunked via the manualChunks split.
 */
import { useState } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer,
  Tooltip as RTooltip, XAxis, YAxis,
} from "recharts";
import { cn } from "@/utils/cn";
import { SEVERITY_META } from "@/components/ui/display";
import type { Severity, SeverityCounts } from "@/types";

const SEVERITY_HEX: Record<Severity, string> = {
  Critical: "#EF4444",
  High: "#F97316",
  Medium: "#EAB308",
  Low: "#38BDF8",
  Info: "#94A3B8",
};

interface DonutDatum {
  name: string;
  value: number;
}

function DarkTooltip({ active, payload, label }: { active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-200/90 dark:border-white/10 bg-white/90 dark:bg-surface-3/90 px-3.5 py-2.5 shadow-xl backdrop-blur-xl">
      {label ? <p className="mb-1.5 font-mono text-2xs font-semibold text-ink">{label}</p> : null}
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2 font-mono text-2xs text-ink">
          <span className="h-2.5 w-2.5 rounded-full shadow-xs" style={{ background: p.color }} aria-hidden />
          <span className="text-ink-muted">{p.name}:</span> <span className="tnum font-bold text-ink">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

export function SeverityDonut({ counts, total }: { counts: SeverityCounts; total: number }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const data: DonutDatum[] = (["critical", "high", "medium", "low"] as const)
    .map((k) => ({ name: k[0].toUpperCase() + k.slice(1), value: counts[k] }))
    .filter((d) => d.value > 0);

  if (total === 0) {
    return <p className="px-1 py-6 text-2xs text-ink-muted">No findings recorded.</p>;
  }

  return (
    <div className="relative h-56 w-full flex items-center justify-center">
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius={58}
            outerRadius={84}
            paddingAngle={3}
            strokeWidth={0}
            animationDuration={850}
            animationEasing="ease-out"
            onMouseEnter={(_, index) => setActiveIndex(index)}
            onMouseLeave={() => setActiveIndex(null)}
          >
            {data.map((d, index) => (
              <Cell
                key={d.name}
                fill={SEVERITY_HEX[d.name as Severity]}
                opacity={activeIndex === null || activeIndex === index ? 1 : 0.35}
                style={{
                  transition: "opacity 0.2s ease-out",
                  cursor: "pointer",
                }}
              />
            ))}
          </Pie>
          <RTooltip content={<DarkTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-3xl font-bold text-ink tnum leading-tight">{total}</span>
        <span className="micro-label">findings</span>
      </div>
    </div>
  );
}

export function SeverityLegend({ counts }: { counts: SeverityCounts }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2">
      {(["Critical", "High", "Medium", "Low"] as Severity[]).map((s) => {
        const meta = SEVERITY_META[s];
        const Icon = meta.icon;
        return (
          <span key={s} className={cn("inline-flex items-center gap-1.5 font-mono text-2xs font-medium", meta.text)}>
            <Icon size={12} aria-hidden />
            {s} <span className="tnum text-ink font-bold">{counts[s.toLowerCase() as keyof SeverityCounts]}</span>
          </span>
        );
      })}
    </div>
  );
}

/** Release trend: decision outcome per scan (latest first, left = oldest). */
export function DecisionTrendChart({ scans }: { scans: { id: string; label: string; result: "approved" | "blocked" | "pending" | "error"; counts: SeverityCounts }[] }) {
  const data = [...scans].reverse().map((s) => ({
    name: s.label,
    critical: s.result === "approved" ? 0 : s.counts.critical,
    high: s.result === "approved" ? 0 : s.counts.high,
    medium: s.result === "approved" ? 0 : s.counts.medium,
    low: s.counts.low,
  }));
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -14 }}>
          <CartesianGrid stroke="#e2e8f0" strokeDasharray="2 3" vertical={false} />
          <XAxis dataKey="name" tick={{ fill: "#64748B", fontSize: 10, fontFamily: "JetBrains Mono Variable" }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
          <YAxis tick={{ fill: "#64748B", fontSize: 10, fontFamily: "JetBrains Mono Variable" }} axisLine={false} tickLine={false} allowDecimals={false} />
          <RTooltip content={<DarkTooltip />} cursor={{ fill: "rgba(2,132,199,0.08)" }} />
          <Bar dataKey="critical" name="Critical" stackId="a" fill={SEVERITY_HEX.Critical} animationDuration={750} animationEasing="ease-out" />
          <Bar dataKey="high" name="High" stackId="a" fill={SEVERITY_HEX.High} animationDuration={750} animationEasing="ease-out" />
          <Bar dataKey="medium" name="Medium" stackId="a" fill={SEVERITY_HEX.Medium} animationDuration={750} animationEasing="ease-out" />
          <Bar dataKey="low" name="Low" stackId="a" fill={SEVERITY_HEX.Low} radius={[3, 3, 0, 0]} animationDuration={750} animationEasing="ease-out" />
          <Legend
            formatter={(v) => <span style={{ color: "#64748B", fontSize: 10, fontFamily: "JetBrains Mono Variable" }}>{v}</span>}
            iconType="circle"
            iconSize={7}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Before/after comparison bars (retest page). */
export function CompareBars({ before, after, baselineLabel, candidateLabel }: { before: SeverityCounts; after: SeverityCounts; baselineLabel: string; candidateLabel: string }) {
  const data = (["critical", "high", "medium", "low"] as const).map((k) => ({
    name: k[0].toUpperCase() + k.slice(1),
    [baselineLabel]: before[k],
    [candidateLabel]: after[k],
  }));
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -14 }}>
          <CartesianGrid stroke="#e2e8f0" strokeDasharray="2 3" vertical={false} />
          <XAxis dataKey="name" tick={{ fill: "#64748B", fontSize: 10, fontFamily: "JetBrains Mono Variable" }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
          <YAxis tick={{ fill: "#64748B", fontSize: 10, fontFamily: "JetBrains Mono Variable" }} axisLine={false} tickLine={false} allowDecimals={false} />
          <RTooltip content={<DarkTooltip />} cursor={{ fill: "rgba(2,132,199,0.08)" }} />
          <Bar dataKey={baselineLabel} fill="#94A3B8" radius={[4, 4, 0, 0]} maxBarSize={38} animationDuration={750} animationEasing="ease-out" />
          <Bar dataKey={candidateLabel} fill="#0284C7" radius={[4, 4, 0, 0]} maxBarSize={38} animationDuration={750} animationEasing="ease-out" />
          <Legend formatter={(v) => <span style={{ color: "#64748B", fontSize: 10, fontFamily: "JetBrains Mono Variable" }}>{v}</span>} iconType="circle" iconSize={7} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
