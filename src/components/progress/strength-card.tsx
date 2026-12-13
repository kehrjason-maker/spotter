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
export function StrengthCard({ rows, weeks, name }: { rows: StrengthRow[]; weeks: number; name: (id: string) => string }) {
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  return (
    <Card aria-labelledby="strength-title">
      <SectionTitle>
        <span id="strength-title">Kraftentwicklung</span>
      </SectionTitle>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Nach deinen ersten ausgewerteten Trainings siehst du hier je Übung, wie sich deine Leistung entwickelt.</p>
      ) : (
        <>
          <p className="mb-2 text-[13px] text-muted">
            {weeks} Wochen · geschätztes Maximalgewicht (1RM)
          </p>
          <ul className="divide-y divide-border">{top.map((r) => <Row key={r.exerciseId} r={r} name={name(r.exerciseId)} />)}</ul>
          {rest.length ? (
            <details className="mt-1">
              <summary className="cursor-pointer py-2 text-sm font-medium text-primary">Alle {rows.length} Übungen</summary>
              <ul className="divide-y divide-border">{rest.map((r) => <Row key={r.exerciseId} r={r} name={name(r.exerciseId)} />)}</ul>
            </details>
          ) : null}
        </>
      )}
    </Card>
  );
}

function Row({ r, name }: { r: StrengthRow; name: string }) {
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
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium">{name}</p>
          <StrengthLine values={r.history} />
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

function StrengthLine({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const points = values.map((value, i) => {
    const y = max === min ? 18 : 32 - 28 * (value - min) / (max - min);
    return `${2 + 156 * i / (values.length - 1)},${y}`;
  });
  return (
    <div className="my-1 flex items-center gap-2 text-xs tabular text-muted">
      <span>{formatDecimalDe(values[0])}</span>
      <svg viewBox="0 0 160 36" preserveAspectRatio="none" className="h-9 min-w-0 flex-1 text-primary" role="img"
        aria-label={`Geschätztes 1RM in kg je Training: ${values.map(v => formatDecimalDe(v)).join(" · ")}`}>
        <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span>{formatDecimalDe(values[values.length - 1])} kg</span>
    </div>
  );
}
