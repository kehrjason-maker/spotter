"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/cn";

export interface ExerciseProgressPoint {
  date: string;
  e1rm: number | null;
  topWeight: number | null;
  volume: number;
  reps: number;
  /** Längste gehaltene Zeit (Halteübungen) */
  duration: number | null;
  /** Geringste Unterstützung (assistierte Übungen) */
  assist: number | null;
}

export type ProgressMetric = "e1rm" | "topWeight" | "volume" | "reps" | "duration" | "assist";
type Metric = ProgressMetric;

const LABELS: Record<Metric, { tab: string; unit: string; digits: number }> = {
  e1rm: { tab: "1RM (geschätzt)", unit: "kg", digits: 1 },
  topWeight: { tab: "Schwerster Satz", unit: "kg", digits: 1 },
  volume: { tab: "Volumen", unit: "kg", digits: 0 },
  reps: { tab: "Wiederholungen", unit: "Wdh.", digits: 0 },
  duration: { tab: "Längster Satz", unit: "s", digits: 0 },
  assist: { tab: "Unterstützung", unit: "kg", digits: 1 },
};

const fmtDate = (d: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short" }).format(new Date(d));
const fmtNum = (v: number, digits: number) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: digits }).format(v);

/** Verlauf einer Übung über die letzten Einheiten (älteste links). */
export function ExerciseProgressChart({ data, metrics }: { data: ExerciseProgressPoint[]; metrics: Metric[] }) {
  const [metric, setMetric] = useState<Metric>(metrics[0]);
  const points = data.filter((d) => d[metric] !== null);
  const cfg = LABELS[metric];
  return (
    <div>
      {metrics.length > 1 ? (
        <div className="mb-2 flex gap-1" role="tablist" aria-label="Kennzahl">
          {metrics.map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={m === metric}
              onClick={() => setMetric(m)}
              className={cn("rounded-full px-3 py-1 text-[13px]", m === metric ? "bg-primary-soft font-medium text-primary" : "text-muted hover:bg-surface-2")}
            >
              {LABELS[m].tab}
            </button>
          ))}
        </div>
      ) : null}
      {points.length < 2 ? (
        <p className="py-4 text-sm text-muted">Für einen Verlauf braucht es mindestens zwei Einheiten mit diesem Wert.</p>
      ) : (
        <div className="h-48 w-full" role="img" aria-label={`${cfg.tab} über ${points.length} Einheiten`}>
          <ResponsiveContainer>
            <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={24} />
              <YAxis
                domain={["auto", "auto"]}
                tickFormatter={(v) => fmtNum(Number(v), 0)}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={44}
              />
              <Tooltip
                contentStyle={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text)" }}
                labelFormatter={(l) => fmtDate(String(l))}
                formatter={(v) => [`${fmtNum(Number(v), cfg.digits)} ${cfg.unit}`, cfg.tab]}
              />
              <Line type="monotone" dataKey={metric} stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--primary)", strokeWidth: 0 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
