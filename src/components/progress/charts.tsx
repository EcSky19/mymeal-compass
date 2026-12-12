"use client";
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
} from "recharts";
import { Card } from "@/components/ui/card";

const C = { olive: "var(--olive)", sea: "var(--sea)", terracotta: "var(--terracotta)", muted: "var(--muted)", border: "var(--border)" };
const axis = { stroke: C.muted, fontSize: 11, tickLine: false, axisLine: false } as const;

export function shortDate(d: string) {
  const [, m, day] = d.split("-").map(Number);
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${day}`;
}

function Frame({ title, subtitle, children, legend }: { title: string; subtitle?: string; children: React.ReactNode; legend?: React.ReactNode }) {
  return (
    <Card className="p-4">
      <div className="mb-2">
        <h2 className="font-semibold">{title}</h2>
        {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
      </div>
      <div className="h-52 w-full">{children}</div>
      {legend && <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">{legend}</div>}
    </Card>
  );
}

const Key = ({ color, label, dashed = false, dot = false }: { color: string; label: string; dashed?: boolean; dot?: boolean }) => (
  <span className="inline-flex items-center gap-1.5">
    {dot ? <span className="size-2 rounded-full" style={{ background: color }} /> : <span className="h-0.5 w-4" style={{ background: dashed ? `repeating-linear-gradient(90deg, ${color} 0 4px, transparent 4px 7px)` : color }} />}
    {label}
  </span>
);

const tooltipStyle = { contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }, labelFormatter: (l: unknown) => (typeof l === "string" && /^\d{4}-/.test(l) ? shortDate(l) : String(l)) };

export function WeightChart({ data, goal, unit }: { data: { date: string; kg: number; avg: number }[]; goal: number | null; unit: string }) {
  const vals = data.flatMap((d) => [d.kg, d.avg]).concat(goal != null ? [goal] : []);
  const min = Math.floor(Math.min(...vals) - 1), max = Math.ceil(Math.max(...vals) + 1);
  return (
    <Frame title="Weight" subtitle="Daily weigh-ins move around; the 7-day average shows the trend." legend={<><Key color={C.olive} label="7-day average" /><Key color={C.muted} label="Weigh-ins" dot />{goal != null && <Key color={C.sea} label="Goal" dashed />}</>}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 5, right: 5, bottom: 0, left: -15 }}>
          <CartesianGrid stroke={C.border} vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} {...axis} minTickGap={24} />
          <YAxis domain={[min, max]} {...axis} width={44} />
          <Tooltip {...tooltipStyle} formatter={(v, n) => [`${v} ${unit}`, n === "avg" ? "7-day average" : "Weigh-in"]} />
          {goal != null && goal >= min && goal <= max && <ReferenceLine y={goal} stroke={C.sea} strokeDasharray="5 4" />}
          <Scatter dataKey="kg" fill={C.muted} />
          <Line dataKey="avg" stroke={C.olive} strokeWidth={3} dot={false} type="monotone" isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </Frame>
  );
}

export function WeeklyChangeChart({ data, unit }: { data: { week: string; change: number | null }[]; unit: string }) {
  const rows = data.filter((d) => d.change != null);
  return (
    <Frame title="Weekly change" subtitle="Change in average weight from one week to the next.">
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 5, right: 5, bottom: 0, left: -15 }}>
          <CartesianGrid stroke={C.border} vertical={false} />
          <XAxis dataKey="week" tickFormatter={shortDate} {...axis} minTickGap={20} />
          <YAxis {...axis} width={48} domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)]} tickFormatter={(v: number) => (Math.round(v * 10) / 10).toString()} />
          <Tooltip {...tooltipStyle} formatter={(v) => [`${Number(v) > 0 ? "+" : ""}${v} ${unit}`, "Change"]} />
          <ReferenceLine y={0} stroke={C.muted} />
          <Bar dataKey="change" radius={[4, 4, 4, 4]}>
            {rows.map((r) => <Cell key={r.week} fill={(r.change ?? 0) <= 0 ? C.olive : C.sea} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </Frame>
  );
}

interface NPoint { key: string; eaten_kcal: number | null; planned_kcal: number | null; target_kcal: number | null; protein_g: number | null; protein_min_g: number | null; protein_max_g: number | null; adherence_pct: number | null; unplanned: number }

export function CaloriesChart({ data, byWeek }: { data: NPoint[]; byWeek: boolean }) {
  return (
    <Frame title={`Calories${byWeek ? " (weekly daily average)" : ""}`} subtitle="Eaten on days you logged, against your plan and target." legend={<><Key color={C.olive} label="Eaten" dot /><Key color={C.sea} label="Planned" /><Key color={C.muted} label="Target" dashed /></>}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 5, right: 5, bottom: 0, left: -10 }}>
          <CartesianGrid stroke={C.border} vertical={false} />
          <XAxis dataKey="key" tickFormatter={shortDate} {...axis} minTickGap={20} />
          <YAxis {...axis} width={48} domain={[0, "auto"]} />
          <Tooltip {...tooltipStyle} formatter={(v, n) => [`${v} kcal`, n === "eaten_kcal" ? "Eaten" : n === "planned_kcal" ? "Planned" : "Target"]} />
          <Bar dataKey="eaten_kcal" fill={C.olive} radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Line dataKey="planned_kcal" stroke={C.sea} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
          <Line dataKey="target_kcal" stroke={C.muted} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </Frame>
  );
}

export function ProteinChart({ data }: { data: NPoint[] }) {
  const lo = Math.min(...data.map((d) => d.protein_min_g ?? Infinity));
  const hi = Math.max(...data.map((d) => d.protein_max_g ?? -Infinity));
  return (
    <Frame title="Protein" subtitle="Daily average on logged days, with your target range shaded." legend={<><Key color={C.sea} label="Eaten" dot /><Key color={C.olive} label="Target range" /></>}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 5, right: 5, bottom: 0, left: -15 }}>
          <CartesianGrid stroke={C.border} vertical={false} />
          <XAxis dataKey="key" tickFormatter={shortDate} {...axis} minTickGap={20} />
          <YAxis {...axis} width={44} domain={[0, (max: number) => Math.ceil(Math.max(max, Number.isFinite(hi) ? hi * 1.1 : 0) / 10) * 10]} />
          <Tooltip {...tooltipStyle} formatter={(v) => [`${v} g`, "Protein"]} />
          {Number.isFinite(lo) && Number.isFinite(hi) && <ReferenceArea y1={lo} y2={hi} fill={C.olive} fillOpacity={0.12} />}
          <Bar dataKey="protein_g" fill={C.sea} radius={[4, 4, 0, 0]} maxBarSize={22} />
        </ComposedChart>
      </ResponsiveContainer>
    </Frame>
  );
}

export function AdherenceChart({ data }: { data: NPoint[] }) {
  return (
    <Frame title="Plan adherence and unplanned meals" subtitle="Share of planned meals eaten (fully, partly or adapted), and unplanned entries." legend={<><Key color={C.olive} label="Adherence %" /><Key color={C.terracotta} label="Unplanned entries" dot /></>}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 5, right: 0, bottom: 0, left: -15 }}>
          <CartesianGrid stroke={C.border} vertical={false} />
          <XAxis dataKey="key" tickFormatter={shortDate} {...axis} minTickGap={20} />
          <YAxis yAxisId="pct" domain={[0, 100]} {...axis} width={44} />
          <YAxis yAxisId="n" orientation="right" allowDecimals={false} {...axis} width={28} />
          <Tooltip {...tooltipStyle} formatter={(v, n) => (n === "adherence_pct" ? [`${v}%`, "Adherence"] : [v, "Unplanned"])} />
          <Bar yAxisId="n" dataKey="unplanned" fill={C.terracotta} fillOpacity={0.7} radius={[4, 4, 0, 0]} maxBarSize={16} />
          <Line yAxisId="pct" dataKey="adherence_pct" stroke={C.olive} strokeWidth={2.5} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </Frame>
  );
}

export function SmallLine({ title, subtitle, data, dataKey, unit, color = C.sea, bars = false }: { title: string; subtitle?: string; data: Record<string, unknown>[]; dataKey: string; unit: string; color?: string; bars?: boolean }) {
  return (
    <Frame title={title} subtitle={subtitle}>
      <ResponsiveContainer>
        {bars ? (
          <BarChart data={data} margin={{ top: 5, right: 5, bottom: 0, left: -10 }}>
            <CartesianGrid stroke={C.border} vertical={false} />
            <XAxis dataKey="key" tickFormatter={shortDate} {...axis} minTickGap={20} />
            <YAxis {...axis} width={48} />
            <Tooltip {...tooltipStyle} formatter={(v) => [`${v} ${unit}`, title]} />
            <Bar dataKey={dataKey} fill={color} radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart>
        ) : (
          <LineChart data={data} margin={{ top: 5, right: 5, bottom: 0, left: -10 }}>
            <CartesianGrid stroke={C.border} vertical={false} />
            <XAxis dataKey="key" tickFormatter={shortDate} {...axis} minTickGap={20} />
            <YAxis {...axis} width={48} domain={["auto", "auto"]} />
            <Tooltip {...tooltipStyle} formatter={(v) => [`${v} ${unit}`, title]} />
            <Line dataKey={dataKey} stroke={color} strokeWidth={2.5} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
          </LineChart>
        )}
      </ResponsiveContainer>
    </Frame>
  );
}
