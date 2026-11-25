/**
 * Charts (spec item 05: custom colours and tooltips — never Recharts
 * defaults). Recharts is lazy-chunked via the manualChunks split.
 */
import { useState } from "react";
import {
  Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart,
  ReferenceLine, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis,
} from "recharts";
import { TrendingDown, TrendingUp } from "lucide-react";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/line-charts-9";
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

const decisionChartConfig = {
  value: {
    label: "Blocking Findings",
    color: "#8b5cf6",
  },
} satisfies ChartConfig;

interface DecisionLinePoint {
  name: string;
  value: number;
  result: "approved" | "blocked" | "pending" | "error";
  critical: number;
  high: number;
  medium: number;
  low: number;
}

function DecisionLineTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: DecisionLinePoint }>;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const isApproved = d.result === "approved";
  return (
    <div className="rounded-xl border border-slate-200/90 dark:border-white/10 bg-white/95 dark:bg-surface-3/95 px-3.5 py-2.5 shadow-xl backdrop-blur-xl">
      <div className="flex items-center justify-between gap-3 mb-1.5">
        <span className="font-mono text-2xs font-semibold text-ink">{d.name}</span>
        <span
          className={cn(
            "font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 rounded",
            isApproved
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              : d.result === "blocked"
              ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
              : "bg-slate-500/15 text-ink-muted"
          )}
        >
          {d.result}
        </span>
      </div>
      <div className="flex items-baseline gap-2 mb-1">
        <span className="font-display text-lg font-bold tnum text-ink">{d.value}</span>
        <span className="text-[11px] text-ink-muted">blocking findings</span>
      </div>
      <div className="flex items-center gap-2.5 font-mono text-[10px] text-ink-muted">
        <span className="text-critical">C:{d.critical}</span>
        <span className="text-high">H:{d.high}</span>
        <span className="text-medium">M:{d.medium}</span>
        <span className="text-low">L:{d.low}</span>
      </div>
    </div>
  );
}

/** Release trend: decision outcome per scan (latest first, left = oldest). */
export function DecisionTrendChart({ scans }: { scans: { id: string; label: string; result: "approved" | "blocked" | "pending" | "error"; counts: SeverityCounts }[] }) {
  const data: DecisionLinePoint[] = [...scans].reverse().map((s) => {
    const critical = s.result === "approved" ? 0 : s.counts.critical;
    const high = s.result === "approved" ? 0 : s.counts.high;
    const medium = s.result === "approved" ? 0 : s.counts.medium;
    const low = s.counts.low;
    return {
      name: s.label,
      value: critical + high,
      result: s.result,
      critical,
      high,
      medium,
      low,
    };
  });

  const values = data.map((d) => d.value);
  const latestPoint = data[data.length - 1];
  const prevPoint = data.length > 1 ? data[data.length - 2] : undefined;
  const highValue = values.length ? Math.max(...values) : 0;
  const lowValue = values.length ? Math.min(...values) : 0;
  const blockedCount = data.filter((d) => d.result === "blocked").length;
  const delta = prevPoint ? (latestPoint?.value ?? 0) - prevPoint.value : 0;
  const activeRefName = latestPoint?.name;

  return (
    <div className="flex flex-col gap-3">
      {/* Stats Row */}
      <div className="flex items-center justify-between flex-wrap gap-2 text-2xs">
        <div className="flex items-center gap-2.5">
          <span className="text-ink-muted">Latest blocking:</span>
          <span className="font-display text-base font-bold tnum text-ink">{latestPoint?.value ?? 0}</span>
          <div
            className={cn(
              "flex items-center gap-1 font-mono text-[11px] font-medium",
              delta <= 0 ? "text-success" : "text-critical"
            )}
          >
            {delta <= 0 ? <TrendingDown className="w-3.5 h-3.5" /> : <TrendingUp className="w-3.5 h-3.5" />}
            <span>{delta > 0 ? `+${delta}` : delta} vs prev</span>
          </div>
        </div>

        <div className="flex items-center gap-4 font-mono text-[11px] text-ink-muted">
          <span>
            Peak: <span className="text-low font-semibold tnum">{highValue}</span>
          </span>
          <span>
            Low: <span className="text-medium font-semibold tnum">{lowValue}</span>
          </span>
          <span>
            Blocked: <span className="text-critical font-semibold tnum">{blockedCount}/{data.length}</span>
          </span>
        </div>
      </div>

      {/* ComposedChart with dotted grid + glowing line + reference line */}
      <ChartContainer
        config={decisionChartConfig}
        className="h-52 w-full aspect-auto [&_.recharts-curve.recharts-tooltip-cursor]:stroke-initial"
      >
        <ComposedChart
          data={data}
          margin={{
            top: 14,
            right: 12,
            left: -12,
            bottom: 8,
          }}
        >
          <defs>
            <linearGradient id="decisionAreaGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={decisionChartConfig.value.color} stopOpacity={0.22} />
              <stop offset="100%" stopColor={decisionChartConfig.value.color} stopOpacity={0.01} />
            </linearGradient>
            <pattern id="decisionDotGrid" x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">
              <circle cx="10" cy="10" r="1" fill="var(--color-hairline)" fillOpacity="0.45" />
            </pattern>
            <filter id="decisionDotShadow" filterUnits="userSpaceOnUse" x="-50" y="-50" width="2000" height="1000">
              <feDropShadow dx="1" dy="2" stdDeviation="2.5" floodColor="rgba(15,23,42,0.4)" />
            </filter>
          </defs>

          <rect x="0" y="0" width="100%" height="100%" fill="url(#decisionDotGrid)" style={{ pointerEvents: "none" }} />

          <CartesianGrid
            strokeDasharray="4 8"
            stroke="var(--color-hairline)"
            strokeOpacity={0.85}
            horizontal={true}
            vertical={false}
          />

          {activeRefName ? (
            <ReferenceLine
              x={activeRefName}
              stroke={decisionChartConfig.value.color}
              strokeDasharray="4 4"
              strokeWidth={1}
            />
          ) : null}

          <XAxis
            dataKey="name"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 10, fill: decisionChartConfig.value.color, fontFamily: "JetBrains Mono Variable" }}
            tickMargin={10}
            interval="preserveStartEnd"
          />

          <YAxis
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
            domain={[0, (dataMax: number) => Math.max(dataMax + 1, 4)]}
            tick={{ fontSize: 10, fill: decisionChartConfig.value.color, fontFamily: "JetBrains Mono Variable" }}
            tickMargin={10}
          />

          <ChartTooltip
            content={<DecisionLineTooltip />}
            cursor={{ strokeDasharray: "3 3", stroke: "var(--color-ink-muted)", strokeOpacity: 0.45 }}
          />

          <Area
            type="monotone"
            dataKey="value"
            fill="url(#decisionAreaGradient)"
            stroke="none"
            isAnimationActive={false}
          />

          <Line
            type="monotone"
            dataKey="value"
            stroke={decisionChartConfig.value.color}
            strokeWidth={2.5}
            connectNulls
            style={{ filter: "drop-shadow(0px 4px 8px rgba(139, 92, 246, 0.45))" }}
            animationDuration={750}
            animationEasing="ease-out"
            dot={(props) => {
              const { cx, cy, payload } = props as { cx?: number; cy?: number; payload?: DecisionLinePoint };
              if (cx === undefined || cy === undefined || !payload) return <g key="empty" />;
              const isHighlighted =
                payload.name === activeRefName || payload.value === highValue || payload.result === "blocked";
              return (
                <circle
                  key={`dot-${payload.name}`}
                  cx={cx}
                  cy={cy}
                  r={isHighlighted ? 5.5 : 3.5}
                  fill={payload.result === "blocked" ? "#ef4444" : decisionChartConfig.value.color}
                  stroke="white"
                  strokeWidth={isHighlighted ? 2 : 1.5}
                  filter="url(#decisionDotShadow)"
                />
              );
            }}
            activeDot={{
              r: 6.5,
              fill: decisionChartConfig.value.color,
              stroke: "white",
              strokeWidth: 2,
              filter: "url(#decisionDotShadow)",
            }}
          />
        </ComposedChart>
      </ChartContainer>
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
