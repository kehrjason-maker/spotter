/**
 * Trainingskalender (Wochenleiste mit Blättern): je Tag trainierte Einheiten und, wo der Plan es
 * hergibt, geplante Einheiten. Vergangene Wochen zeigen nur echte Trainings, nichts wird erfunden.
 * Geplant ist in der aktuellen Woche, was die zentrale Trainingslogik als offen führt (inkl.
 * Verschieben/Überspringen), in künftigen Wochen nur Tage mit festem Wochentag.
 */
import { addDays } from "../../dates";
import type { SlotState } from "./week";

export type CalendarMark = "completed" | "partial" | "overdue" | "planned" | "skipped" | null;

export interface CalendarItem {
  label: string;
  /** `overdue`: in dieser Woche geplant, Tag vorbei, noch nicht trainiert → nachholbar (wie die Hauptaktion). */
  status: "completed" | "partial" | "aborted" | "active" | "overdue" | "planned" | "moved" | "skipped";
  /** Gespeichertes Training: Link zur Auswertung */
  sessionId: string | null;
  /** Geplanter Plantag: öffnet die Tagesansicht */
  dayId: string | null;
  /** Nur bei `overdue`: genau diese Einheit schlägt die Hauptaktion zum Nachholen vor. */
  makeUp?: boolean;
}

export interface CalendarDay {
  date: string;
  mark: CalendarMark;
  items: CalendarItem[];
}

export interface CalendarWeek {
  monday: string;
  days: CalendarDay[];
}

export interface CalendarInput {
  today: string;
  /** Montag der aktuellen Woche */
  monday: string;
  weeksBack: number;
  weeksAhead: number;
  /** Trainings mit Datum in der Zeitzone des Nutzers */
  sessions: readonly { id: string; name: string; status: string; date: string; finalized: boolean }[];
  /** Slots der aktuellen Woche aus trainingState */
  slots: readonly { dayId: string; date: string; state: SlotState }[];
  /** Plantage, die diese Woche schon trainiert wurden */
  trainedDayIds: ReadonlySet<string>;
  days: readonly { id: string; name: string; weekday: number | null }[];
  /** Einheit, die die Hauptaktion gerade nachholen lässt (trainingState: next.reason „overdue“). */
  makeUpDayId?: string | null;
}

const SESSION_ORDER: Record<string, number> = { completed: 0, partial: 1, active: 2, aborted: 3 };

export function buildCalendar(input: CalendarInput): CalendarWeek[] {
  const byDate = new Map<string, CalendarItem[]>();
  for (const s of input.sessions) {
    const status: CalendarItem["status"] = !s.finalized ? "active" : s.status === "completed" ? "completed" : s.status === "aborted" ? "aborted" : "partial";
    const list = byDate.get(s.date) ?? [];
    list.push({ label: s.name, status, sessionId: s.finalized ? s.id : null, dayId: null });
    byDate.set(s.date, list);
  }
  const name = new Map(input.days.map((d) => [d.id, d.name]));
  const weeks: CalendarWeek[] = [];
  for (let w = -input.weeksBack; w <= input.weeksAhead; w++) {
    const monday = addDays(input.monday, w * 7);
    const days: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(monday, i);
      const items = [...(byDate.get(date) ?? [])].sort((a, b) => SESSION_ORDER[a.status] - SESSION_ORDER[b.status]);
      if (w === 0) {
        for (const slot of input.slots) {
          if (slot.date !== date || input.trainedDayIds.has(slot.dayId)) continue;
          const status: CalendarItem["status"] =
            slot.state === "skipped" ? "skipped" : slot.date < input.today ? "overdue" : slot.state === "moved" ? "moved" : "planned";
          items.push({
            label: name.get(slot.dayId) ?? "Einheit",
            status,
            sessionId: null,
            dayId: slot.dayId,
            ...(status === "overdue" ? { makeUp: slot.dayId === input.makeUpDayId } : {}),
          });
        }
      } else if (w > 0) {
        for (const d of input.days) if (d.weekday === i) items.push({ label: d.name, status: "planned", sessionId: null, dayId: d.id });
      }
      days.push({ date, mark: markOf(items), items });
    }
    weeks.push({ monday, days });
  }
  return weeks;
}

function markOf(items: CalendarItem[]): CalendarMark {
  if (items.some((i) => i.status === "completed")) return "completed";
  if (items.some((i) => i.status === "partial")) return "partial";
  if (items.some((i) => i.status === "overdue")) return "overdue";
  if (items.some((i) => i.status === "planned" || i.status === "moved")) return "planned";
  if (items.some((i) => i.status === "skipped")) return "skipped";
  return null;
}

/** ISO-Kalenderwoche (für die Überschrift „KW 51“). */
export function isoWeek(date: string): number {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7);
}
