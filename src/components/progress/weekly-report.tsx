import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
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

/** „7.–13. Dez. 2026“ bzw. „30. Nov. – 6. Dez. 2026“ (kurz, damit die Kopfzeile auf schmale Handys passt). */
function rangeDe(from: string, to: string): string {
  const end = formatDateDe(to, { day: "numeric", month: "short", year: "numeric" });
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}.–${end}`;
  return `${formatDateDe(from, { day: "numeric", month: "short" })} – ${end}`;
}

/** Zeitraum-Auswahl: aktuelle Woche ist Standard; abgeschlossene Wochen sind als Rückblick gekennzeichnet. */
function PeriodTabs({ active, currentMonday }: { active: "current" | "last" | "30" | "90" | "other"; currentMonday: string }) {
  const tabs = [
    // Mit Datum statt nur „/progress“: so bleibt der aufgeklappte Bericht offen.
    { key: "current", label: "Diese Woche", href: `/progress?woche=${currentMonday}` },
    { key: "last", label: "Vorwoche", href: `/progress?woche=${addDays(currentMonday, -7)}` },
    { key: "30", label: "30 Tage", href: "/progress?zeitraum=30" },
    { key: "90", label: "90 Tage", href: "/progress?zeitraum=90" },
  ] as const;
  return (
    <nav aria-label="Zeitraum wählen" className="mb-3 grid grid-cols-[1.25fr_1fr_1fr_1fr] gap-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={active === t.key ? "page" : undefined}
          className={cn(
            "inline-flex h-9 items-center justify-center whitespace-nowrap rounded-full px-1 text-[13px] font-medium",
            active === t.key ? "bg-text text-bg" : "bg-surface-2 text-muted hover:text-text",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function WeeklyReportCard({ report, currentMonday, today }: { report: WeeklyReport; currentMonday: string; today: string }) {
  const { monday, training, nutrition, weight, period } = report;
  const isWeek = period.kind === "week";
  const length = isWeek ? 7 : period.days;
  const last = addDays(monday, length - 1);
  const running = isWeek ? monday === currentMonday : last >= today;
  const active = !isWeek ? (String(period.days) as "30" | "90") : running ? "current" : monday === addDays(currentMonday, -7) ? "last" : "other";
  const title = !isWeek
    ? `Letzte ${period.days} Tage`
    : running
      ? "Diese Woche"
      : monday === addDays(currentMonday, -7)
        ? "Letzte Woche"
        : `Woche ab ${formatDateDe(monday)}`;
  const status = isWeek ? (running ? "läuft · Stand heute" : "abgeschlossener Wochenrückblick") : "bis heute";
  const range = rangeDe(monday, running && !isWeek ? today : last);
  const empty = training.sessions === 0 && !training.aborted && training.workingSets === 0 && nutrition.daysWithEntries === 0 && weight.weighIns === 0;
  const elapsed = running && isWeek ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${monday}T00:00:00Z`)) / 86400000) + 1 : length;

  return (
    <Card aria-label="Auswertung">
      <PeriodTabs active={active} currentMonday={currentMonday} />
      <div className="-mt-1 mb-3 flex items-center gap-2">
        {isWeek ? (
          <Link href={`/progress?woche=${addDays(monday, -7)}`} aria-label="Vorherige Woche" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2">
            <ChevronLeft className="h-5 w-5" />
          </Link>
        ) : null}
        <div className="flex-1 text-center">
          <p className="text-[15px] font-semibold">{title}</p>
          <p className="text-[12px] text-muted">
            {range} · {status}
          </p>
        </div>
        {isWeek ? (
          running ? (
            <span className="h-10 w-10" aria-hidden />
          ) : (
            <Link href={`/progress?woche=${addDays(monday, 7)}`} aria-label="Nächste Woche" className="grid h-10 w-10 place-items-center rounded-full text-muted hover:bg-surface-2">
              <ChevronRight className="h-5 w-5" />
            </Link>
          )
        ) : null}
      </div>

      {empty ? (
        <p className="text-sm text-muted">
          {running && isWeek
            ? "Diese Woche gibt es noch keine Einträge. Gespeicherte Trainings, Mahlzeiten und Gewichtsmessungen erscheinen hier sofort."
            : "In diesem Zeitraum gibt es keine Einträge zu Training, Ernährung oder Gewicht."}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat
              label={report.hasPlan && training.planned ? "Einheiten vollständig" : "Einheiten"}
              value={report.hasPlan && training.planned ? `${training.completed ?? 0} / ${training.planned}` : String(training.sessions)}
            />
            <Stat
              label="Arbeitssätze"
              value={training.workingSets ? formatNumberDe(training.workingSets) : "–"}
              hint={isWeek && training.plannedWorkingSets ? `Plan ${training.plannedWorkingSets}` : undefined}
            />
            <Stat
              label="Gewichtstrend"
              value={weight.changeKg === null ? "–" : `${weight.changeKg > 0 ? "+" : ""}${formatNumberDe(weight.changeKg, 1)} kg`}
              hint={weight.changeKg === null ? (weight.weighIns ? (isWeek ? "Vorwoche fehlt" : "Vergleich fehlt") : "keine Messung") : undefined}
            />
          </div>
          {training.partial || training.skipped || training.extra || training.aborted ? (
            <p className="text-[13px] text-muted">
              {[
                training.partial ? `${training.partial} teilweise absolviert` : null,
                training.skipped ? `${training.skipped} Tag${training.skipped === 1 ? "" : "e"} übersprungen` : null,
                training.extra ? `${training.extra} zusätzliche Einheit${training.extra === 1 ? "" : "en"}` : null,
                training.aborted ? `${training.aborted} abgebrochen (zählt nicht als Einheit)` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : null}

          <VolumeTable rows={report.volume} hasPlan={report.hasPlan} running={running} plannedWorkingSets={isWeek ? training.plannedWorkingSets : null} doneWorkingSets={training.workingSets} />
          <NutritionBlock n={nutrition} days={elapsed} />
        </div>
      )}
    </Card>
  );
}

/** So viele Muskeln sind sofort sichtbar, der Rest aufklappbar. */
const VISIBLE_MUSCLES = 6;

function VolumeTable({
  rows,
  hasPlan,
  running,
  plannedWorkingSets,
  doneWorkingSets,
}: {
  rows: VolumeRow[];
  hasPlan: boolean;
  running: boolean;
  plannedWorkingSets: number | null;
  doneWorkingSets: number;
}) {
  if (!rows.length) return null;
  if (rows.every((r) => r.actual === 0)) {
    return (
      <div>
        <h3 className="text-sm font-medium">Belastung je Muskel</h3>
        <p className="text-[13px] text-muted">
          {running ? "Noch keine Einheit abgeschlossen" : "Keine Einheit abgeschlossen"}
          {plannedWorkingSets ? `; dein Plan sieht ${formatNumberDe(plannedWorkingSets)} Arbeitssätze pro Woche vor.` : "."}
        </p>
      </div>
    );
  }
  const first = rows.slice(0, VISIBLE_MUSCLES);
  const rest = rows.slice(VISIBLE_MUSCLES);
  return (
    <div>
      <h3 className="text-sm font-medium">Belastung je Muskel{hasPlan ? " (Ist / Plan)" : ""}</h3>
      {plannedWorkingSets ? (
        <p className="mb-1 text-[13px] text-muted tabular">
          {formatNumberDe(doneWorkingSets)} von {formatNumberDe(plannedWorkingSets)} geplanten Arbeitssätzen {running ? "bisher " : ""}absolviert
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
      <details className="mt-2 text-sm text-muted"><summary className="cursor-pointer py-3">Wie werden die Sätze gezählt?</summary>
        Belastung aus erledigten Arbeitssätzen: als Hauptmuskel zählt ein Satz voll, als Hilfsmuskel halb (übliche Näherung, keine Messung). Weil eine Übung mehrere Muskeln trainiert, ergibt die Summe mehr als die Zahl der Arbeitssätze.{hasPlan ? " Plan = Belastung laut aktivem Plan." : ""}
      </details>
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
          {r.direct !== undefined && (r.indirect ?? 0) > 0 ? (
            <span className="ml-1.5 text-[12px] text-muted tabular">
              {formatNumberDe(r.direct)} direkt + {formatNumberDe(r.indirect ?? 0)} indirekt × ½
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

function NutritionBlock({ n, days }: { n: WeeklyReport["nutrition"]; days: number }) {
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
            {n.daysWithEntries} von {days} {days === 1 ? "Tag" : "Tagen"} erfasst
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
