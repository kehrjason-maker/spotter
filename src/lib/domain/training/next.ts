/**
 * Nächste Trainingsaktion: einzige Quelle für „Heute“ und die Trainingsseite.
 *
 * Regeln (nachvollziehbar aus Plan und Verlauf, ohne erzwungenen Wechsel):
 * - Heute vollständig oder teilweise trainiert → Ergebnis zeigen („Training abgeschlossen“ / „Teilweise absolviert“).
 * - Abgebrochene Einheiten zählen nie als erledigt: Der Tag bleibt offen und wird erneut angeboten,
 *   die Rotation flexibler Tage rückt nicht weiter. Der Abbruch wird transparent angezeigt.
 * - Reihenfolge der Startempfehlung: heute fälliger Plantag → verpasster Tag (wenn diese Woche nichts mehr kommt)
 *   → nächste offene flexible Einheit der Rotation → noch nie trainiert: erste Einheit des Plans (neue Nutzer landen
 *   nicht auf „Ruhetag“) → sonst Ruhetag mit nächstem Termin.
 * Ein laufendes Workout liegt lokal auf dem Gerät und hat in der Oberfläche immer Vorrang („Training fortsetzen“).
 */
import {
  doneByDay,
  flexibleDays,
  isTrainedStatus,
  nextFlexibleDay,
  nextSlot,
  trainedByDay,
  weekProgress,
  weekSchedule,
  type DayOverride,
  type PlanDayRef,
  type WeekProgress,
  type WeekSession,
  type WeekSlot,
} from "./week";

export type StartReason = "today" | "overdue" | "flexible" | "first";
export type RestReason = "rest_day" | "skipped_today" | "week_done";

export type NextAction =
  | { kind: "start"; dayId: string; reason: StartReason; slot: WeekSlot | null }
  | { kind: "rest"; reason: RestReason; /** Nächster Termin bzw. nächste Einheit (optional vorziehbar). */ upcoming: { dayId: string; slot: WeekSlot | null } | null; skippedDayId: string | null };

export interface TrainingStateInput<S extends WeekSession> {
  days: PlanDayRef[];
  overrides: DayOverride[];
  monday: string;
  today: string;
  /** Einheiten dieser Woche (Tage bereits auf die aktuelle Planversion abgebildet). */
  sessions: S[];
  /** Trainingstag der zuletzt trainierten (nicht abgebrochenen) Plan-Einheit, auch aus früheren Wochen. */
  lastTrainedDayId: string | null;
  /** Lokales Datum (Zeitzone des Nutzers) eines Zeitstempels. */
  dateOf: (iso: string) => string;
  /**
   * Lokales Datum, an dem der aktive Plan angelegt wurde. Plantage davor gab es für den Nutzer noch nicht:
   * Sie gelten weder als verpasst („nachholen“) noch als geplant im Wochenfortschritt.
   */
  planStartedOn?: string | null;
}

export interface TrainingState<S extends WeekSession> {
  slots: WeekSlot[];
  flexIds: string[];
  /** Bestes Ergebnis je Tag (inkl. Abbruch, nur für die Anzeige). */
  resultByDay: Map<string, S>;
  /** Trainierte Tage (vollständig/teilweise): Grundlage der Planung. */
  trainedByDay: Map<string, S>;
  /** Heute trainierte Einheit (vollständig vor teilweise, Plan oder spontan); null, wenn heute nichts absolviert wurde. */
  trainedToday: S | null;
  /** Heute abgebrochene Einheit, falls heute nichts absolviert wurde. */
  abortedToday: S | null;
  next: NextAction;
  progress: WeekProgress;
}

export function trainingState<S extends WeekSession>(input: TrainingStateInput<S>): TrainingState<S> {
  const { days, overrides, monday, today, sessions, lastTrainedDayId, dateOf, planStartedOn } = input;
  const allSlots = weekSchedule(days, overrides, monday);
  // Termine vor dem Planstart (z. B. Montag, wenn der Plan am Sonntag erstellt wurde) zählen nicht – außer, dafür wurde trainiert.
  const trainedAll = trainedByDay(sessions);
  const slots = planStartedOn ? allSlots.filter((s) => s.date >= planStartedOn || trainedAll.has(s.dayId)) : allSlots;
  const flexIds = flexibleDays(days).map((d) => d.id);
  const skipped = new Set(overrides.filter(o => o.action === "skip").map(o => o.trainingDayId));
  const first = days.find(d => !skipped.has(d.id));
  const resultByDay = doneByDay(sessions);
  const trained = trainedAll;

  const todays = sessions
    .filter((s) => s.finalized_at && s.started_at && dateOf(s.started_at) === today)
    .sort((a, b) => (b.started_at ?? "").localeCompare(a.started_at ?? ""));
  const trainedToday = todays.find((s) => s.status === "completed") ?? todays.find((s) => isTrainedStatus(s.status)) ?? null;
  const abortedToday = trainedToday ? null : (todays.find((s) => s.status === "aborted") ?? null);

  const open = slots.filter((s) => s.state !== "skipped" && !trained.has(s.dayId));
  const dueToday = open.find((s) => s.date === today) ?? null;
  const upcoming = nextSlot(slots, trained, today);
  const skippedToday = slots.find((s) => s.state === "skipped" && s.plannedDate === today && !trained.has(s.dayId)) ?? null;

  let next: NextAction;
  if (dueToday) {
    next = { kind: "start", dayId: dueToday.dayId, reason: "today", slot: dueToday };
  } else if (upcoming && upcoming.date < today) {
    // Nichts mehr kommt diese Woche, aber ein Tag ist offen: heute nachholen.
    next = { kind: "start", dayId: upcoming.dayId, reason: "overdue", slot: upcoming };
  } else {
    const flexId = nextFlexibleDay(flexIds.filter(id => !skipped.has(id)), lastTrainedDayId, trained);
    if (flexId && !trained.has(flexId)) {
      next = { kind: "start", dayId: flexId, reason: "flexible", slot: null };
    } else if (!days.some((d) => d.id === lastTrainedDayId) && sessions.length === 0 && first) {
      // Neuer Plan ohne jedes Training: direkt mit Tag 1 beginnen können, statt „Heute ist Ruhetag“ zu sehen.
      next = { kind: "start", dayId: first.id, reason: "first", slot: null };
    } else if (upcoming) {
      next = { kind: "rest", reason: skippedToday ? "skipped_today" : "rest_day", upcoming: { dayId: upcoming.dayId, slot: upcoming }, skippedDayId: skippedToday?.dayId ?? null };
    } else {
      next = {
        kind: "rest",
        reason: skippedToday ? "skipped_today" : slots.length || flexIds.length ? "week_done" : "rest_day",
        upcoming: flexId ? { dayId: flexId, slot: null } : null,
        skippedDayId: skippedToday?.dayId ?? null,
      };
    }
  }

  const progress = weekProgress(slots, sessions, flexIds);
  progress.skipped += flexIds.filter(id => skipped.has(id) && !trained.has(id)).length;
  return { slots, flexIds, resultByDay, trainedByDay: trained, trainedToday, abortedToday, next, progress };
}
