import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Card, SectionTitle } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { addDays, formatDateDe, formatNumberDe } from "@/lib/dates";
import { MUSCLE_LABELS_DE } from "@/lib/domain/muscles";
import type { VolumeRow, VolumeStatus } from "@/lib/domain/report/weekly";
import type { WeeklyReport } from "@/server/report-queries";

const STATUS: Record<VolumeStatus, { label: string; cls: string }> = {
  on: { label: "im Plan", cls: "text-muted" },
  under: { label: "unter Plan", cls: "text-warning" },
  over: { label: "über Plan", cls: "text-muted" },
  extra: { label: "nicht geplant", cls: "text-muted" },
};

export function WeeklyReportCard({ report, currentMonday }: { report: WeeklyReport; currentMonday: string }) {
  const { monday, training, nutrition, weight } = report;
  const sunday = addDays(monday, 6);
  const running = monday === currentMonday;
  const title = running ? "Diese Woche (läuft)" : monday === addDays(currentMonday, -7) ? "Letzte Woche" : `Woche ab ${formatDateDe(monday)}`;
  const range = `${formatDateDe(monday, { day: "numeric", month: "short" })} – ${formatDateDe(sunday, { day: "numeric", month: "short", year: "numeric" })}`;
  const empty = training.sessions === 0 && nutrition.daysWithEntries === 0 && weight.weighIns === 0;

  return (
    <Card aria-label="Wochenrückblick">
      <SectionTitle>Wochenrückblick</SectionTitle>
      <nav className="-mt-1 mb-3 flex items-center gap-2" aria-label="Woche wählen">
        <Link href={`/progress?woche=${addDays(monday, -7)}`} aria-label="Vorherige Woche" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div className="flex-1 text-center">
          <p className="text-[15px] font-semibold">{title}</p>
          <p className="text-[12px] text-muted">{range}</p>
        </div>
        {running ? (
          <span className="h-10 w-10" aria-hidden />
        ) : (
          <Link href={`/progress?woche=${addDays(monday, 7)}`} aria-label="Nächste Woche" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2">
            <ChevronRight className="h-5 w-5" />
          </Link>
        )}
      </nav>

      {empty ? (
        <p className="text-sm text-muted">In dieser Woche gibt es keine Einträge zu Training, Ernährung oder Gewicht.</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat
              label={report.hasPlan && training.planned ? "Plantage erledigt" : "Einheiten"}
              value={report.hasPlan && training.planned ? `${training.completed} / ${training.planned}` : String(training.sessions)}
            />
            <Stat label="Arbeitssätze" value={training.sessions ? formatNumberDe(training.workingSets) : "–"} />
            <Stat
              label="Gewichtstrend"
              value={weight.changeKg === null ? "–" : `${weight.changeKg > 0 ? "+" : ""}${formatNumberDe(weight.changeKg, 1)} kg`}
              hint={weight.changeKg === null ? (weight.weighIns ? "Vorwoche fehlt" : "keine Messung") : undefined}
            />
          </div>
          {training.skipped || training.extra ? (
            <p className="text-[13px] text-muted">
              {[training.skipped ? `${training.skipped} Tag${training.skipped === 1 ? "" : "e"} übersprungen` : null, training.extra ? `${training.extra} zusätzliche Einheit${training.extra === 1 ? "" : "en"}` : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : null}

          <VolumeTable rows={report.volume} hasPlan={report.hasPlan} running={running} />
          <NutritionBlock n={nutrition} />
        </div>
      )}
    </Card>
  );
}

/** So viele Muskeln sind sofort sichtbar, der Rest aufklappbar. */
const VISIBLE_MUSCLES = 6;

function VolumeTable({ rows, hasPlan, running }: { rows: VolumeRow[]; hasPlan: boolean; running: boolean }) {
  if (!rows.length) return null;
  const plannedTotal = rows.reduce((n, r) => n + (r.planned ?? 0), 0);
  if (rows.every((r) => r.actual === 0)) {
    return (
      <div>
        <h3 className="text-sm font-medium">Sätze je Muskel</h3>
        <p className="text-[13px] text-muted">
          {running ? "Noch keine Einheit abgeschlossen" : "Keine Einheit abgeschlossen"}
          {plannedTotal ? `; dein Plan sieht ${formatNumberDe(Math.round(plannedTotal))} effektive Sätze pro Woche vor.` : "."}
        </p>
      </div>
    );
  }
  const doneTowardPlan = rows.reduce((n, r) => n + (r.planned ? Math.min(r.actual, r.planned) : 0), 0);
  const share = hasPlan && plannedTotal > 0 ? Math.round((doneTowardPlan / plannedTotal) * 100) : null;
  const first = rows.slice(0, VISIBLE_MUSCLES);
  const rest = rows.slice(VISIBLE_MUSCLES);
  return (
    <div>
      <h3 className="text-sm font-medium">Sätze je Muskel{hasPlan ? " (Ist / Plan)" : ""}</h3>
      {share !== null ? (
        <p className="mb-1 text-[13px] text-muted">
          Geplantes Wochenvolumen {running ? "bisher " : ""}zu {share} % erreicht
        </p>
      ) : null}
      <ul className="divide-y divide-border" aria-label="Sätze je Muskel">
        {first.map((r) => (
          <MuscleRow key={r.muscle} r={r} running={running} />
        ))}
      </ul>
      {rest.length ? (
        <details className="group">
          <summary className="cursor-pointer py-2 text-[13px] font-medium text-primary">
            <span className="group-open:hidden">Alle {rows.length} Muskeln anzeigen</span>
            <span className="hidden group-open:inline">Weniger anzeigen</span>
          </summary>
          <ul className="divide-y divide-border" aria-label="Weitere Muskeln">
            {rest.map((r) => (
              <MuscleRow key={r.muscle} r={r} running={running} />
            ))}
          </ul>
        </details>
      ) : null}
      <p className="mt-2 text-[12px] text-muted">
        Erledigte Arbeitssätze. Direkt = Muskel ist Hauptmuskel der Übung; indirekt = Hilfsmuskel, zählt in der Summe halb (übliche Näherung, keine Messung).{hasPlan ? " Plan = Wochenvolumen deines aktiven Plans." : ""}
      </p>
    </div>
  );
}

function MuscleRow({ r, running }: { r: VolumeRow; running: boolean }) {
  const max = Math.max(r.actual, r.planned ?? 0, 1);
  return (
    <li className="py-1.5">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span>
          {MUSCLE_LABELS_DE[r.muscle]}
          {r.direct !== undefined && (r.direct > 0 || (r.indirect ?? 0) > 0) ? (
            <span className="ml-1.5 text-[12px] text-muted tabular">
              {formatNumberDe(r.direct)} direkt · {formatNumberDe(r.indirect ?? 0)} indirekt
            </span>
          ) : null}
        </span>
        <span className="tabular">
          {formatNumberDe(r.actual, r.actual % 1 ? 1 : 0)}
          {r.planned !== null ? <span className="text-muted"> / {formatNumberDe(r.planned, r.planned % 1 ? 1 : 0)}</span> : null}
          {r.status && !running ? <span className={cn("ml-2 text-[12px]", STATUS[r.status].cls)}>{STATUS[r.status].label}</span> : null}
        </span>
      </div>
      <div className="relative mt-1 h-1.5 rounded-full bg-surface-2" aria-hidden>
        <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${(r.actual / max) * 100}%` }} />
        {r.planned ? <div className="absolute inset-y-[-2px] w-0.5 bg-text/60" style={{ left: `calc(${(r.planned / max) * 100}% - 1px)` }} /> : null}
      </div>
    </li>
  );
}

function NutritionBlock({ n }: { n: WeeklyReport["nutrition"] }) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-medium">Ernährung</h3>
      {n.daysWithEntries === 0 ? (
        <p className="text-[13px] text-muted">Keine Einträge im Tagebuch.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Stat label={n.targetKcal ? `kcal Ø (Ziel ${formatNumberDe(n.targetKcal)})` : "kcal Ø"} value={n.avgKcal === null ? "–" : formatNumberDe(n.avgKcal)} />
            <Stat label={n.targetProteinG ? `Protein Ø (Ziel ${formatNumberDe(n.targetProteinG)} g)` : "Protein Ø"} value={n.avgProteinG === null ? "–" : `${formatNumberDe(n.avgProteinG)} g`} />
          </div>
          <p className="mt-1 text-[12px] text-muted">
            {n.daysWithEntries} von 7 Tagen erfasst
            {n.completeDays < n.daysWithEntries ? `, ${n.daysWithEntries - n.completeDays} davon mit Einträgen ohne Kalorienangabe (nicht im Schnitt)` : ""}. Schnitt nur über erfasste Tage.
          </p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <p className="text-lg font-semibold tabular">{value}</p>
      <p className="text-[12px] text-muted">{hint ? `${label} (${hint})` : label}</p>
    </div>
  );
}
