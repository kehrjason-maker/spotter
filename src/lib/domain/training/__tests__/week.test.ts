import { describe, expect, it } from "vitest";
import { doneByDay, dueToday, flexibleDays, lineageResolver, nextFlexibleDay, mapSessionsToDays, moveTargets, nextSlot, weekProgress, weekSchedule } from "../week";

const monday = "2026-11-30";
const days = [
  { id: "a", weekday: 0 },
  { id: "b", weekday: 2 },
  { id: "c", weekday: 4 },
  { id: "flex", weekday: null },
];
const session = (dayId: string, status = "completed", spontaneous = false) => ({
  training_day_id: dayId,
  is_spontaneous: spontaneous,
  status,
  started_at: "2026-12-01T10:00:00Z",
  finalized_at: "2026-12-01T11:00:00Z",
});

describe("weekSchedule", () => {
  it("legt Plantage auf Daten der Woche und lässt flexible Tage weg", () => {
    const s = weekSchedule(days, [], monday);
    expect(s.map((x) => [x.dayId, x.date, x.state])).toEqual([
      ["a", "2026-11-30", "planned"],
      ["b", "2026-12-02", "planned"],
      ["c", "2026-12-04", "planned"],
    ]);
  });

  it("verschiebt und überspringt nur die betroffenen Tage", () => {
    const s = weekSchedule(days, [
      { trainingDayId: "b", action: "move", movedTo: "2026-12-05" },
      { trainingDayId: "c", action: "skip", movedTo: null },
    ], monday);
    expect(s.map((x) => [x.dayId, x.date, x.weekday, x.state])).toEqual([
      ["a", "2026-11-30", 0, "planned"],
      ["c", "2026-12-04", 4, "skipped"],
      ["b", "2026-12-05", 5, "moved"],
    ]);
  });

  it("ignoriert ein Verschiebeziel außerhalb der Woche", () => {
    const s = weekSchedule(days, [{ trainingDayId: "a", action: "move", movedTo: "2026-12-09" }], monday);
    expect(s[0]).toMatchObject({ dayId: "a", state: "planned", date: "2026-11-30" });
  });
});

describe("nächste Einheit und heute fällig", () => {
  const slots = weekSchedule(days, [{ trainingDayId: "b", action: "skip", movedTo: null }], monday);
  it("nimmt heute fällige Tage zuerst, übersprungene nie", () => {
    expect(dueToday(slots, new Map(), "2026-12-02")).toEqual([]);
    expect(nextSlot(slots, new Map(), "2026-12-02")?.dayId).toBe("c");
    expect(nextSlot(slots, new Map(), "2026-11-30")?.dayId).toBe("a");
  });
  it("bietet verpasste Tage zum Nachholen an, wenn nichts mehr kommt", () => {
    const done = doneByDay([session("c")]);
    expect(nextSlot(slots, done, "2026-12-05")?.dayId).toBe("a");
    expect(nextSlot(slots, doneByDay([session("a"), session("c")]), "2026-12-05")).toBeNull();
  });
  it("zeigt verschobene Tage am neuen Datum als fällig", () => {
    const moved = weekSchedule(days, [{ trainingDayId: "c", action: "move", movedTo: "2026-12-03" }], monday);
    expect(dueToday(moved, new Map(), "2026-12-03").map((s) => s.dayId)).toEqual(["c"]);
    expect(dueToday(moved, new Map(), "2026-12-04")).toEqual([]);
  });
});

describe("weekProgress", () => {
  it("zählt vollständige Plantage, Übersprungenes und zusätzliche Einheiten getrennt", () => {
    const slots = weekSchedule(days, [{ trainingDayId: "c", action: "skip", movedTo: null }], monday);
    const p = weekProgress(slots, [session("a"), session("b", "partial"), session("x", "completed", true)]);
    expect(p).toEqual({ planned: 3, completed: 1, partial: 1, skipped: 1, extra: 1 });
  });
  it("zählt einen übersprungenen, aber doch trainierten Tag nicht als übersprungen", () => {
    const slots = weekSchedule(days, [{ trainingDayId: "a", action: "skip", movedTo: null }], monday);
    expect(weekProgress(slots, [session("a")])).toMatchObject({ completed: 1, skipped: 0 });
  });
});

describe("weekProgress mit flexiblen Tagen", () => {
  it("zählt flexible Tage als geplant und erledigt", () => {
    const flexPlan = [
      { id: "p1", weekday: null },
      { id: "q1", weekday: null },
      { id: "p2", weekday: null },
      { id: "q2", weekday: null },
    ];
    const slots = weekSchedule(flexPlan, [], monday);
    expect(slots).toEqual([]);
    const ids = flexibleDays(flexPlan).map((d) => d.id);
    expect(weekProgress(slots, [session("p1"), session("q1", "partial")], ids)).toEqual({ planned: 4, completed: 1, partial: 1, skipped: 0, extra: 0 });
  });
});

describe("nextFlexibleDay", () => {
  const ids = ["p1", "q1", "p2", "q2"];
  it("beginnt ohne Vorgeschichte mit dem ersten Tag", () => {
    expect(nextFlexibleDay(ids, null, new Map())).toBe("p1");
  });
  it("rotiert nach der zuletzt trainierten Einheit, auch über die Woche hinaus", () => {
    expect(nextFlexibleDay(ids, "q1", new Map())).toBe("p2");
    expect(nextFlexibleDay(ids, "q2", new Map())).toBe("p1");
  });
  it("überspringt diese Woche erledigte Tage, solange einer offen ist", () => {
    const done = doneByDay([session("p1"), session("q1")]);
    expect(nextFlexibleDay(ids, "q2", done)).toBe("p2");
  });
  it("läuft weiter, wenn alle erledigt sind", () => {
    const done = doneByDay(ids.map((id) => session(id)));
    expect(nextFlexibleDay(ids, "p2", done)).toBe("q2");
  });
  it("ignoriert einen unbekannten letzten Tag (z. B. Tag mit festem Wochentag)", () => {
    expect(nextFlexibleDay(ids, "a", new Map())).toBe("p1");
    expect(nextFlexibleDay([], null, new Map())).toBeNull();
  });
});

describe("moveTargets", () => {
  it("bietet nur heute bis Sonntag an, ohne das aktuelle Datum", () => {
    const slot = weekSchedule(days, [], monday)[2];
    expect(moveTargets(slot, monday, "2026-12-03")).toEqual(["2026-12-03", "2026-12-05", "2026-12-06"]);
  });
});

describe("Fortführung über Planversionen", () => {
  it("ordnet Einheiten älterer Versionen dem neuesten Nachfolger zu", () => {
    const resolve = lineageResolver([
      { id: "v2", continues_day_id: "v1" },
      { id: "v3", continues_day_id: "v2" },
    ]);
    expect(resolve("v1")).toBe("v3");
    expect(resolve("v3")).toBe("v3");
    expect(resolve("andere")).toBe("andere");
    const s = { training_day_id: "v1", is_spontaneous: false, status: "completed", started_at: "2026-12-01T10:00:00Z", finalized_at: "2026-12-01T11:00:00Z" };
    expect(doneByDay(mapSessionsToDays([s], resolve)).has("v3")).toBe(true);
  });
  it("bricht bei fehlerhaften Kreisen ab", () => {
    const resolve = lineageResolver([
      { id: "a", continues_day_id: "b" },
      { id: "b", continues_day_id: "a" },
    ]);
    expect(["a", "b"]).toContain(resolve("a"));
  });
});
