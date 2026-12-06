"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ExerciseProgressPoint, ProgressMetric } from "./exercise-progress-chart";

const fmtDate = (d: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short" }).format(new Date(d));
const fmtNum = (v: number, digits: number) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: digits }).format(v);

export default function ExerciseProgressLine({
  points,
  metric,
  unit,
  digits,
  tab,
}: {
  points: ExerciseProgressPoint[];
  metric: ProgressMetric;
  unit: string;
  digits: number;
  tab: string;
}) {
  return (
    <ResponsiveContainer>
      <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={24} />
        <YAxis domain={["auto", "auto"]} tickFormatter={(v) => fmtNum(Number(v), 0)} tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
        <Tooltip
          contentStyle={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text)" }}
          labelFormatter={(l) => fmtDate(String(l))}
          formatter={(v) => [`${fmtNum(Number(v), digits)} ${unit}`, tab]}
        />
        <Line type="monotone" dataKey={metric} stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--primary)", strokeWidth: 0 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
