"use client";

import { useState } from "react";
import { LineChart } from "@/components/ui/line-chart";
import type { StrengthRow } from "@/lib/domain/progress/strength";

type Series = { id: string; name: string; points: StrengthRow["points"] };
const format = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });

export function StrengthChart({ series }: { series: Series[] }) {
  const [id, select] = useState("");
  const [estimate, setEstimate] = useState(false);
  const current = series.find(s => s.id === id) ?? series[0];
  if (!current) return <p className="text-sm text-muted">Noch keine auswertbaren Arbeitssätze.</p>;
  const weighted = current.points.some(p => p.load > 0);
  const canEstimate = current.points.some(p => p.estimate !== null);
  const estimated = estimate && canEstimate;
  const unit = weighted ? "kg" : "Wdh.";
  const label = estimated ? "1RM geschätzt" : weighted ? "Schwerster Satz" : "Max. Wiederholungen";
  const data = current.points.flatMap(p => {
    const line = estimated ? p.estimate : weighted ? p.load || null : p.reps;
    return line === null ? [] : [{date:p.date, line}];
  });
  return (
    <div className="space-y-2">
      <select aria-label="Übung für Kraftentwicklung" value={current.id}
        onChange={e => {select(e.target.value); setEstimate(false);}}
        className="w-full min-w-0 truncate rounded-xl border border-border bg-bg px-3 py-3 text-base font-medium">
        {series.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-xl tabular">{format.format(data.at(-1)!.line)} {unit}</strong>
        {canEstimate && weighted ? (
          <div className="flex rounded-xl bg-bg p-1">
            {["Gewicht", "1RM geschätzt"].map((item,i) => (
              <button key={item} type="button" aria-pressed={estimated === Boolean(i)}
                className="rounded-lg px-2 py-2 text-xs font-medium text-muted aria-pressed:bg-primary-soft aria-pressed:text-primary"
                onClick={() => setEstimate(Boolean(i))}>{item}</button>
            ))}
          </div>
        ) : <span className="text-sm text-muted">{label}</span>}
      </div>
      <LineChart key={current.id + label} data={data} area height={158} unit={unit} lineLabel={label}
        format={v => format.format(v) + " " + unit} ariaLabel={current.name + " · " + label + " · " + data.length + " Einheiten"} />
      {data.length === 1 && <p className="text-xs text-muted">Ab der zweiten Einheit siehst du die Kurve.</p>}
    </div>
  );
}
