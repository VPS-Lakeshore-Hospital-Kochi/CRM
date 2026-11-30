"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type Series = { key: string; label: string; color: 1 | 2 | 3 | 4 | 5 | 6 | "muted"; dashed?: boolean };
type Format = "number" | "inr" | "percent";

const colorOf = (c: Series["color"]) => (c === "muted" ? "var(--chart-muted)" : `var(--series-${c})`);

function format(value: number, kind: Format): string {
  if (kind === "percent") return `${Math.round(value)}%`;
  if (kind === "inr") {
    const abs = Math.abs(value);
    if (abs >= 1e7) return `₹${(value / 1e7).toFixed(2).replace(/\.?0+$/, "")} Cr`;
    if (abs >= 1e5) return `₹${(value / 1e5).toFixed(1).replace(/\.?0+$/, "")} L`;
    return `₹${Math.round(value).toLocaleString("en-IN")}`;
  }
  return value.toLocaleString("en-IN");
}

const axisTick = { fontSize: 11.5, fill: "var(--chart-axis)" };

function ChartTooltip({
  active,
  payload,
  label,
  kind,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
  kind: Format;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-card px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-semibold text-ink">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="num flex items-center gap-2 text-ink-2">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          {p.name}
          <span className="ml-auto pl-3 font-semibold text-ink">{format(Number(p.value), kind)}</span>
        </p>
      ))}
    </div>
  );
}

/**
 * Change over time, one y-axis. Lines for rates and running figures, bars for counts per period.
 * A legend appears only when there is more than one series; text stays in ink, never series colour.
 */
export function TrendChart({
  data,
  series,
  kind = "line",
  valueFormat = "number",
  height = 240,
  stacked = false,
}: {
  data: Record<string, string | number | null>[];
  series: Series[];
  kind?: "line" | "bar";
  valueFormat?: Format;
  height?: number;
  stacked?: boolean;
}) {
  const shared = (
    <>
      <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
      <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: "var(--line)" }} />
      <YAxis
        tick={axisTick}
        tickLine={false}
        axisLine={false}
        width={valueFormat === "inr" ? 62 : 40}
        tickFormatter={(v: number) => format(v, valueFormat)}
        allowDecimals={false}
      />
      <Tooltip cursor={{ fill: "var(--navy-tint)", stroke: "var(--line-strong)" }} content={<ChartTooltip kind={valueFormat} />} />
      {series.length > 1 && (
        <Legend
          iconType="circle"
          iconSize={8}
          // Keep the order the series were given in, not alphabetical.
          itemSorter={null}
          wrapperStyle={{ fontSize: 12, paddingTop: 6 }}
          formatter={(value: string) => <span style={{ color: "var(--ink-2)" }}>{value}</span>}
        />
      )}
    </>
  );
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        {kind === "bar" ? (
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="28%" barGap={2}>
            {shared}
            {series.map((s) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                fill={colorOf(s.color)}
                radius={stacked ? 0 : [4, 4, 0, 0]}
                maxBarSize={28}
                stackId={stacked ? "stack" : undefined}
                stroke={stacked ? "var(--card)" : undefined}
                strokeWidth={stacked ? 1 : 0}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        ) : (
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            {shared}
            {series.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stroke={colorOf(s.color)}
                strokeWidth={2}
                strokeDasharray={s.dashed ? "5 4" : undefined}
                dot={{ r: 3, strokeWidth: 0, fill: colorOf(s.color) }}
                activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
