import { describe, expect, it } from "vitest";
import { doneByDay, dueToday, lineageResolver, mapSessionsToDays, moveTargets, nextSlot, weekProgress, weekSchedule } from "../week";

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
    expect(p).toEqual({ planned: 3, completed: 1, skipped: 1, extra: 1 });
  });
  it("zählt einen übersprungenen, aber doch trainierten Tag nicht als übersprungen", () => {
    const slots = weekSchedule(days, [{ trainingDayId: "a", action: "skip", movedTo: null }], monday);
    expect(weekProgress(slots, [session("a")])).toMatchObject({ completed: 1, skipped: 0 });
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
