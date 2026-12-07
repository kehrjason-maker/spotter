"use client";

import { useState } from "react";
import { LineChart } from "@/components/ui/line-chart";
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
        <p className="py-4 text-sm text-muted">Für einen Verlauf fehlen noch Daten: Es braucht mindestens zwei ausgewertete Einheiten mit diesem Wert (bisher {points.length}).</p>
      ) : (
        <LineChart
          data={points.map((p) => ({ date: p.date, line: p[metric] }))}
          format={(v) => `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: cfg.digits }).format(v)} ${cfg.unit}`}
          lineLabel={cfg.tab}
          unit={cfg.unit === "Wdh." ? "Wiederholungen" : cfg.unit === "s" ? "Sekunden" : cfg.unit}
          ariaLabel={`${cfg.tab} über ${points.length} Einheiten`}
        />
      )}
    </div>
  );
}
