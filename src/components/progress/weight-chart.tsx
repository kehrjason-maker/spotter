"use client";

import { Area, AreaChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface WeightPoint {
  date: string;
  weight: number;
  trend: number;
}

const fmtDate = (d: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export function WeightChart({ data }: { data: WeightPoint[] }) {
  const values = data.flatMap((d) => [d.weight, d.trend]);
  const min = Math.floor(Math.min(...values) - 0.5);
  const max = Math.ceil(Math.max(...values) + 0.5);
  return (
    <div className="h-56 w-full" role="img" aria-label={`Gewichtsverlauf mit ${data.length} Messungen und geglättetem Trend`}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.18} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis domain={[min, max]} tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
          <Tooltip
            contentStyle={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text)" }}
            labelFormatter={(l) => fmtDate(String(l))}
            formatter={(v, name) => [`${Number(v).toFixed(1).replace(".", ",")} kg`, name === "trend" ? "Trend" : "Messung"]}
          />
          <Area type="monotone" dataKey="trend" stroke="var(--primary)" strokeWidth={2.5} fill="url(#trendFill)" dot={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="weight" stroke="transparent" dot={{ r: 2.5, fill: "var(--text-muted)", strokeWidth: 0 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
