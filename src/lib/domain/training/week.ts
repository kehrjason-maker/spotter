/**
 * Trainingswoche: geplante Tage mit Überspringen/Verschieben für die laufende Woche.
 * Einzige Quelle für „Heute dran“, „Nächste Einheit“ und den Wochenfortschritt
 * (Heute-Seite und Trainingsseite zeigen damit dieselben Zahlen).
 */
import { addDays } from "../../dates";

export interface PlanDayRef {
  id: string;
  weekday: number | null; // 0 = Montag … 6 = Sonntag
}

export interface DayOverride {
  trainingDayId: string;
  action: "skip" | "move";
  movedTo: string | null;
}

export interface WeekSession {
  training_day_id: string | null;
  is_spontaneous: boolean;
  status: string;
  started_at: string | null;
  finalized_at: string | null;
}

export type SlotState = "planned" | "moved" | "skipped";

export interface WeekSlot {
  dayId: string;
  /** Datum laut Plan */
  plannedDate: string;
  /** Datum nach Verschieben (bei „skipped“ = plannedDate) */
  date: string;
  weekday: number;
  state: SlotState;
}

/** Geplante Tage der Woche ab `monday`, nach (verschobenem) Datum sortiert. Tage ohne Wochentag sind flexibel und fehlen hier. */
export function weekSchedule(days: PlanDayRef[], overrides: DayOverride[], monday: string): WeekSlot[] {
  const byDay = new Map(overrides.map((o) => [o.trainingDayId, o]));
  return days
    .filter((d): d is PlanDayRef & { weekday: number } => d.weekday !== null)
    .map((d) => {
      const plannedDate = addDays(monday, d.weekday);
      const o = byDay.get(d.id);
      if (o?.action === "skip") return { dayId: d.id, plannedDate, date: plannedDate, weekday: d.weekday, state: "skipped" as const };
      if (o?.action === "move" && o.movedTo && o.movedTo !== plannedDate) {
        const weekday = Math.round((Date.parse(`${o.movedTo}T00:00:00Z`) - Date.parse(`${monday}T00:00:00Z`)) / 86400000);
        if (weekday >= 0 && weekday <= 6) return { dayId: d.id, plannedDate, date: o.movedTo, weekday, state: "moved" as const };
      }
      return { dayId: d.id, plannedDate, date: plannedDate, weekday: d.weekday, state: "planned" as const };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.plannedDate.localeCompare(b.plannedDate));
}

const RESULT_RANK: Record<string, number> = { completed: 3, partial: 2, aborted: 1 };

/** Zählt als trainiert (für Rotation, „erledigt“ und Wochenplanung). Abgebrochene Einheiten nie. */
export function isTrainedStatus(status: string): boolean {
  return status === "completed" || status === "partial";
}

/**
 * Je Trainingstag das beste ausgewertete Ergebnis dieser Woche (vollständig > teilweise > abgebrochen,
 * bei Gleichstand das zuletzt begonnene). Enthält auch abgebrochene Versuche (für die Anzeige).
 */
export function doneByDay<S extends WeekSession>(sessions: S[]): Map<string, S> {
  const out = new Map<string, S>();
  for (const s of sessions) {
    if (!s.finalized_at || !s.training_day_id || s.is_spontaneous) continue;
    const prev = out.get(s.training_day_id);
    const rank = RESULT_RANK[s.status] ?? 0;
    const prevRank = prev ? (RESULT_RANK[prev.status] ?? 0) : -1;
    if (!prev || rank > prevRank || (rank === prevRank && (s.started_at ?? "") > (prev.started_at ?? ""))) out.set(s.training_day_id, s);
  }
  return out;
}

/** Je Trainingstag die trainierte Einheit dieser Woche (ohne abgebrochene Versuche): Grundlage der Planung. */
export function trainedByDay<S extends WeekSession>(sessions: S[]): Map<string, S> {
  return new Map([...doneByDay(sessions)].filter(([, s]) => isTrainedStatus(s.status)));
}

/** Heute fällige, noch nicht trainierte Tage (Plan oder verschoben, nicht übersprungen). */
export function dueToday(slots: WeekSlot[], done: Map<string, unknown>, today: string): WeekSlot[] {
  return slots.filter((s) => s.state !== "skipped" && s.date === today && !done.has(s.dayId));
}

/**
 * Nächste Einheit: heute fällig, sonst der nächste kommende offene Tag dieser Woche,
 * sonst ein verpasster offener Tag (nachholen). Übersprungene und erledigte Tage zählen nicht.
 */
export function nextSlot(slots: WeekSlot[], done: Map<string, unknown>, today: string): WeekSlot | null {
  const open = slots.filter((s) => s.state !== "skipped" && !done.has(s.dayId));
  return open.find((s) => s.date === today) ?? open.find((s) => s.date > today) ?? open.find((s) => s.date < today) ?? null;
}

export interface WeekProgress {
  planned: number;
  completed: number;
  /** Teilweise absolvierte Plan-Einheiten (zählen nicht als vollständig). */
  partial: number;
  skipped: number;
  extra: number;
}

/**
 * Wochenfortschritt: vollständig und teilweise absolvierte Einheiten, übersprungene Tage, zusätzliche spontane Einheiten.
 * Flexible Tage (ohne Wochentag) zählen je einmal pro Woche als geplant.
 */
export function weekProgress(slots: WeekSlot[], sessions: WeekSession[], flexibleDayIds: string[] = []): WeekProgress {
  const done = doneByDay(sessions);
  const flex = flexibleDayIds.filter((id) => !slots.some((s) => s.dayId === id));
  return {
    planned: slots.length + flex.length,
    completed: [...slots.map((s) => s.dayId), ...flex].filter((id) => done.get(id)?.status === "completed").length,
    partial: [...slots.map((s) => s.dayId), ...flex].filter((id) => done.get(id)?.status === "partial").length,
    skipped: slots.filter((s) => s.state === "skipped" && !isTrainedStatus(done.get(s.dayId)?.status ?? "")).length,
    extra: sessions.filter((s) => s.finalized_at && s.is_spontaneous && s.status !== "aborted").length,
  };
}

/** Flexible Trainingstage (ohne festen Wochentag) in Planreihenfolge. */
export function flexibleDays<D extends PlanDayRef>(days: D[]): D[] {
  return days.filter((d) => d.weekday === null);
}

/**
 * Nächste flexible Einheit: Rotation in Planreihenfolge nach der zuletzt trainierten Plan-Einheit.
 * Diese Woche bereits erledigte flexible Tage werden übersprungen, solange noch einer offen ist;
 * sind alle erledigt, läuft die Rotation einfach weiter (zusätzliche Einheit).
 * `lastDayId`: Trainingstag der zuletzt ausgewerteten Plan-Einheit (auch aus früheren Wochen).
 */
export function nextFlexibleDay(flexDayIds: string[], lastDayId: string | null, doneThisWeek: Map<string, unknown>): string | null {
  if (!flexDayIds.length) return null;
  const lastIdx = lastDayId ? flexDayIds.indexOf(lastDayId) : -1;
  const start = (lastIdx + 1) % flexDayIds.length;
  for (let i = 0; i < flexDayIds.length; i++) {
    const id = flexDayIds[(start + i) % flexDayIds.length];
    if (!doneThisWeek.has(id)) return id;
  }
  return flexDayIds[start];
}

/** Zieldaten zum Verschieben: ab heute bis Sonntag, ohne das aktuelle Datum. */
export function moveTargets(slot: WeekSlot, monday: string, today: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    if (d >= today && d !== slot.date) out.push(d);
  }
  return out;
}

/** Fortführung eines Trainingstags in einer neueren Planversion bzw. einem neuen Plan. */
export interface DayLineageEdge {
  id: string;
  continues_day_id: string;
}

/**
 * Ordnet frühere Trainingstage ihrem neuesten Nachfolger zu (letzte Planversion bzw. neuer
 * Plan, der den Tag fortführt). Damit bleiben erledigte, übersprungene und verschobene Tage
 * der Woche nach einer Planänderung erhalten. Tage ohne Nachfolger bleiben unverändert.
 */
export function lineageResolver(edges: DayLineageEdge[]): (dayId: string) => string {
  const child = new Map<string, string>();
  // Bei mehreren Nachfolgern gewinnt der zuletzt gelieferte (Abfrage ist nach Anlage sortiert).
  for (const e of edges) child.set(e.continues_day_id, e.id);
  return (dayId) => {
    let id = dayId;
    const seen = new Set([id]);
    for (let next = child.get(id); next && !seen.has(next); next = child.get(id)) {
      seen.add(next);
      id = next;
    }
    return id;
  };
}

/** Einheiten dem fortführenden Tag des aktuellen Plans zuordnen. */
export function mapSessionsToDays<S extends WeekSession>(sessions: S[], resolve: (dayId: string) => string): S[] {
  return sessions.map((s) => (s.training_day_id ? { ...s, training_day_id: resolve(s.training_day_id) } : s));
}
