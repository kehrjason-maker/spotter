import { StrengthChart } from "./strength-chart";
import { ExerciseThumb } from "@/components/training/exercise-thumb";
import type { Exercise } from "@/lib/domain/exercises/types";
import Link from "next/link";
import { Card, SectionTitle } from "@/components/ui/card";
import { formatDecimalDe } from "@/lib/dates";
import type { StrengthRow } from "@/lib/domain/progress/strength";
import { TREND_MIN_SESSIONS, type TrendState } from "@/lib/domain/progression/engine";

const TREND_LABEL: Record<TrendState, { text: string; cls: string }> = {
  progressing: { text: "Fortschritt", cls: "text-primary" },
  fluctuation: { text: "stabil", cls: "text-muted" },
  bad_day: { text: "letzte Einheit schwächer", cls: "text-muted" },
  declining: { text: "sinkt", cls: "text-warning" },
  stagnation: { text: "Plateau", cls: "text-warning" },
  insufficient_data: { text: "zu wenige Daten", cls: "text-muted" },
};

/** Kraftentwicklung je Übung (geschätztes 1RM, Bestwerte, Häufigkeit, Verlaufsbewertung). */
export function StrengthCard({
  rows,
  weeks,
  name,
  exercise,
}: {
  rows: StrengthRow[];
  weeks: number;
  name: (id: string) => string;
  /** Für das Übungsbild; ohne Treffer erscheint das neutrale Piktogramm. */
  exercise?: (id: string) => Exercise | undefined;
}) {
  const series = rows.filter(r => r.points.length).map(r => ({
    id: r.exerciseId, name: name(r.exerciseId), points: r.points,
  })).sort((a,b) => b.points.length - a.points.length);
  return (
    <Card aria-labelledby="strength-title">
      <SectionTitle action={<span className="text-xs text-muted">{weeks} Wochen</span>}>
        <span id="strength-title">Kraftentwicklung</span>
      </SectionTitle>
      <StrengthChart series={series} />
      {rows.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer py-2 text-sm font-medium text-primary">Übungsdetails ({rows.length})</summary>
          <ul className="divide-y divide-border">{rows.map(r => <Row key={r.exerciseId} r={r} name={name(r.exerciseId)} exercise={exercise?.(r.exerciseId)} />)}</ul>
        </details>
      )}
    </Card>
  );
}

function Row({ r, name, exercise }: { r: StrengthRow; name: string; exercise?: Exercise }) {
  const t = TREND_LABEL[r.trend.state];
  const main =
    r.latestE1rm !== null
      ? `${formatDecimalDe(r.latestE1rm)} kg`
      : r.maxReps !== null
        ? `max. ${r.maxReps} Wdh.${r.mode === "assisted" ? " (unterstützt)" : ""}`
        : "–";
  const change = r.changePct === null ? null : `${r.changePct > 0 ? "+" : r.changePct < 0 ? "−" : "±"}${formatDecimalDe(Math.abs(r.changePct))} %`;
  return (
    <li>
      <Link href={`/training/exercises/${r.exerciseId}`} className="flex items-start gap-3 py-2.5">
        <ExerciseThumb exercise={exercise} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium">{name}</p>
          <p className="text-[13px] text-muted tabular">
            {r.sessions} {r.sessions === 1 ? "Einheit" : "Einheiten"} · {formatDecimalDe(r.perWeek)}/Woche
            {r.heaviest ? ` · bester Satz ${formatDecimalDe(r.heaviest.weightKg)}×${r.heaviest.reps}` : ""}
          </p>
          <p className={`text-[13px] ${t.cls}`} title={r.trend.explanation}>
            {r.trend.state === "insufficient_data"
              ? `Trend ab ${TREND_MIN_SESSIONS} Einheiten`
              : t.text}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[15px] font-semibold tabular">{main}</p>
          {r.latestE1rm !== null ? <p className="text-[12px] text-muted">1RM geschätzt</p> : null}
          {change ? <p title="Geschätztes 1RM: erste vs. letzte vergleichbare Einheit im Zeitraum" className={`text-[13px] tabular ${r.changePct! > 0 ? "text-primary" : r.changePct! < 0 ? "text-warning" : "text-muted"}`}>{change}</p> : null}
        </div>
      </Link>
    </li>
  );
}
