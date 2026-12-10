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
  const top = rows.slice(0, 6);
  const rest = rows.slice(6);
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
            Letzte {weeks} Wochen. 1RM = geschätztes Maximalgewicht (Epley-Formel aus Gewicht, Wiederholungen und RIR), kein gemessener Wert. Jede Übung und Maschine wird nur mit sich selbst verglichen. Die Veränderung in % erscheint erst ab {TREND_MIN_SESSIONS} vergleichbaren Einheiten (abgebrochene Trainings zählen nicht).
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
          <p className="text-[13px] text-muted tabular">
            {r.sessions} {r.sessions === 1 ? "Einheit" : "Einheiten"} · {formatDecimalDe(r.perWeek)}/Woche
            {r.heaviest ? ` · bester Satz ${formatDecimalDe(r.heaviest.weightKg)}×${r.heaviest.reps}` : ""}
          </p>
          <p className={`text-[13px] ${t.cls}`} title={r.trend.explanation}>
            {r.trend.state === "insufficient_data"
              ? `Trend ab ${TREND_MIN_SESSIONS} vergleichbaren Einheiten (bisher ${r.trend.sessions}${r.abortedSessions ? ", abgebrochene zählen nicht" : ""})`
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
