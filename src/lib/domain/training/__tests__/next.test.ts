import { describe, expect, it } from "vitest";
import { trainingState } from "../next";

const monday = "2026-11-30"; // Montag
const dateOf = (iso: string) => iso.slice(0, 10);
const flexDays = [
  { id: "push", weekday: null },
  { id: "pull", weekday: null },
  { id: "legs", weekday: null },
  { id: "upper", weekday: null },
];
const fixedDays = [
  { id: "a", weekday: 0 },
  { id: "b", weekday: 2 },
  { id: "c", weekday: 4 },
];
let n = 0;
const s = (dayId: string | null, status: string, day: string, spontaneous = false) => ({
  id: `s${++n}`,
  training_day_id: dayId,
  is_spontaneous: spontaneous,
  status,
  started_at: `${day}T10:00:00Z`,
  finalized_at: `${day}T11:00:00Z`,
});
const base = { overrides: [], monday, dateOf };

describe("trainingState: flexible Pläne", () => {
  it("abgebrochenes PUSH gilt nicht als erledigt: kein „Training abgeschlossen“, PUSH wird erneut angeboten", () => {
    const st = trainingState({ ...base, days: flexDays, today: "2026-12-01", sessions: [s("push", "aborted", "2026-12-01")], lastTrainedDayId: "upper" });
    expect(st.trainedToday).toBeNull();
    expect(st.abortedToday?.training_day_id).toBe("push");
    expect(st.next).toMatchObject({ kind: "start", dayId: "push", reason: "flexible" });
    expect(st.progress).toMatchObject({ planned: 4, completed: 0, partial: 0 });
    // Abbruch bleibt für die Anzeige sichtbar
    expect(st.resultByDay.get("push")?.status).toBe("aborted");
    expect(st.trainedByDay.has("push")).toBe(false);
  });

  it("Rotation läuft nach der zuletzt trainierten Einheit weiter", () => {
    const st = trainingState({ ...base, days: flexDays, today: "2026-12-01", sessions: [], lastTrainedDayId: "push" });
    expect(st.next).toMatchObject({ kind: "start", dayId: "pull" });
  });

  it("teilweise absolviert: heute als Teiltraining gekennzeichnet, nicht vollständig", () => {
    const st = trainingState({ ...base, days: flexDays, today: "2026-12-01", sessions: [s("push", "partial", "2026-12-01")], lastTrainedDayId: "push" });
    expect(st.trainedToday?.status).toBe("partial");
    expect(st.progress).toMatchObject({ completed: 0, partial: 1 });
    expect(st.next).toMatchObject({ kind: "start", dayId: "pull" });
  });

  it("vollständig absolviert schlägt einen späteren Abbruch am selben Tag", () => {
    const st = trainingState({
      ...base,
      days: flexDays,
      today: "2026-12-01",
      sessions: [s("push", "completed", "2026-12-01"), { ...s("pull", "aborted", "2026-12-01"), started_at: "2026-12-01T18:00:00Z" }],
      lastTrainedDayId: "push",
    });
    expect(st.trainedToday?.training_day_id).toBe("push");
    expect(st.abortedToday).toBeNull();
    expect(st.progress.completed).toBe(1);
  });

  it("alle flexiblen Einheiten erledigt: Woche erledigt, nächste Rotation optional", () => {
    const sessions = flexDays.map((d, i) => s(d.id, "completed", `2026-11-3${i === 0 ? 0 : 0}`));
    const st = trainingState({ ...base, days: flexDays, today: "2026-12-03", sessions, lastTrainedDayId: "upper" });
    expect(st.next).toMatchObject({ kind: "rest", reason: "week_done", upcoming: { dayId: "push" } });
    expect(st.progress).toMatchObject({ planned: 4, completed: 4 });
  });
});

describe("trainingState: feste Wochentage", () => {
  it("heute fälliger Tag nach Abbruch wird erneut angeboten", () => {
    const st = trainingState({ ...base, days: fixedDays, today: "2026-12-02", sessions: [s("b", "aborted", "2026-12-02")], lastTrainedDayId: "a" });
    expect(st.next).toMatchObject({ kind: "start", dayId: "b", reason: "today" });
    expect(st.abortedToday?.training_day_id).toBe("b");
  });

  it("Ruhetag zeigt den nächsten Termin", () => {
    const st = trainingState({ ...base, days: fixedDays, today: "2026-12-01", sessions: [s("a", "completed", "2026-11-30")], lastTrainedDayId: "a" });
    expect(st.next).toMatchObject({ kind: "rest", reason: "rest_day", upcoming: { dayId: "b" } });
  });

  it("neuer Plan ohne jedes Training: an einem Ruhetag wird Tag 1 angeboten statt „Ruhetag“", () => {
    const st = trainingState({ ...base, days: fixedDays, today: "2026-12-01", sessions: [], lastTrainedDayId: null });
    expect(st.next).toMatchObject({ kind: "start", dayId: "a", reason: "first" });
  });

  it("neuer Plan: ein heute fälliger Tag hat Vorrang vor Tag 1", () => {
    const st = trainingState({ ...base, days: fixedDays, today: "2026-12-02", sessions: [], lastTrainedDayId: null });
    expect(st.next).toMatchObject({ kind: "start", dayId: "b", reason: "today" });
  });

  it("nach einem abgebrochenen ersten Versuch gilt der Nutzer nicht mehr als neu (Ruhetag bleibt Ruhetag)", () => {
    const st = trainingState({ ...base, days: fixedDays, today: "2026-12-01", sessions: [s("a", "aborted", "2026-12-01")], lastTrainedDayId: null });
    expect(st.next.kind).toBe("rest");
  });

  it("übersprungener Tag heute: Ruhetag mit Hinweis", () => {
    const st = trainingState({
      ...base,
      days: fixedDays,
      overrides: [{ trainingDayId: "b", action: "skip", movedTo: null }],
      today: "2026-12-02",
      sessions: [s("a", "completed", "2026-11-30")],
      lastTrainedDayId: "a",
    });
    expect(st.next).toMatchObject({ kind: "rest", reason: "skipped_today", skippedDayId: "b", upcoming: { dayId: "c" } });
    expect(st.progress.skipped).toBe(1);
  });

  it("verpasster Tag wird nachgeholt, wenn diese Woche nichts mehr kommt", () => {
    const st = trainingState({ ...base, days: fixedDays, today: "2026-12-05", sessions: [s("a", "completed", "2026-11-30"), s("c", "completed", "2026-12-04")], lastTrainedDayId: "c" });
    expect(st.next).toMatchObject({ kind: "start", dayId: "b", reason: "overdue" });
  });

  it("abgebrochener Tag zählt weder als erledigt noch als übersprungen", () => {
    const st = trainingState({ ...base, days: fixedDays, today: "2026-12-05", sessions: [s("a", "aborted", "2026-11-30"), s("b", "completed", "2026-12-02"), s("c", "completed", "2026-12-04")], lastTrainedDayId: "c" });
    expect(st.next).toMatchObject({ kind: "start", dayId: "a", reason: "overdue" });
    expect(st.progress).toMatchObject({ planned: 3, completed: 2, skipped: 0 });
  });
});

describe("trainingState: spontane Einheiten", () => {
  it("spontanes Training heute zählt als heute trainiert und zusätzlich, ein abgebrochenes nicht", () => {
    const st = trainingState({ ...base, days: fixedDays, today: "2026-12-01", sessions: [s(null, "completed", "2026-12-01", true), s(null, "aborted", "2026-11-30", true)], lastTrainedDayId: null });
    expect(st.trainedToday?.is_spontaneous).toBe(true);
    expect(st.progress.extra).toBe(1);
  });
});

it("überspringt flexible Tage nur in der betroffenen Woche", () => {
  const week = (ids: string[]) => trainingState({ ...base, days: flexDays, today: monday, sessions: [], lastTrainedDayId: null,
    overrides: ids.map(trainingDayId => ({ trainingDayId, action: "skip" as const, movedTo: null })) });
  expect(week(["push"]).next).toMatchObject({kind:"start",dayId:"pull"});
  expect(week(["push"]).progress).toMatchObject({planned:4, skipped:1, completed:0});
  expect(week(flexDays.map(d => d.id)).next).toMatchObject({kind:"rest",upcoming:null});
  expect(week([]).next).toMatchObject({kind:"start",dayId:"push"});
});
