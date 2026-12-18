import { describe, expect, it } from "vitest";
import { buildCalendar, isoWeek } from "../calendar";

const days = [
  { id: "push", name: "Push", weekday: 0 },
  { id: "pull", name: "Pull", weekday: 3 },
  { id: "flex", name: "Beine", weekday: null },
];

describe("buildCalendar", () => {
  const base = {
    today: "2026-12-16",
    monday: "2026-12-14",
    weeksBack: 1,
    weeksAhead: 1,
    days,
    trainedDayIds: new Set<string>(["push"]),
    slots: [
      { dayId: "push", date: "2026-12-14", state: "planned" as const },
      { dayId: "pull", date: "2026-12-18", state: "moved" as const },
    ],
    sessions: [
      { id: "s1", name: "Push", status: "completed", date: "2026-12-14", finalized: true },
      { id: "s0", name: "Frei", status: "aborted", date: "2026-12-09", finalized: true },
      { id: "s2", name: "Pull", status: "partial", date: "2026-12-10", finalized: true },
    ],
  };

  it("vergangene Wochen zeigen nur echte Trainings", () => {
    const [past] = buildCalendar(base);
    expect(past.monday).toBe("2026-12-07");
    const wed = past.days[2];
    expect(wed.items).toEqual([{ label: "Frei", status: "aborted", sessionId: "s0", dayId: null }]);
    expect(wed.mark).toBeNull(); // Abbruch zählt nicht als trainiert
    expect(past.days[3].mark).toBe("partial");
    expect(past.days.filter((d) => d.mark === "planned")).toHaveLength(0);
  });

  it("aktuelle Woche: trainiert vor geplant, verschobene Tage am neuen Datum", () => {
    const [, current] = buildCalendar(base);
    expect(current.days[0].mark).toBe("completed");
    expect(current.days[0].items).toHaveLength(1); // trainierter Plantag nicht zusätzlich als geplant
    expect(current.days[3].items).toHaveLength(0); // Pull wurde auf Freitag verschoben
    expect(current.days[4]).toMatchObject({ mark: "planned", items: [{ label: "Pull", status: "moved", dayId: "pull" }] });
  });

  it("vorbei und nicht trainiert: verpasst; nachholen nur bei der Einheit der Hauptaktion", () => {
    const [, current] = buildCalendar({
      ...base,
      makeUpDayId: "pull",
      trainedDayIds: new Set(),
      sessions: [],
      slots: [
        { dayId: "push", date: "2026-12-14", state: "planned" },
        { dayId: "flex", date: "2026-12-16", state: "planned" },
        { dayId: "pull", date: "2026-12-15", state: "moved" },
      ],
    });
    expect(current.days[0]).toMatchObject({ mark: "overdue", items: [{ label: "Push", status: "overdue", dayId: "push", makeUp: false }] });
    expect(current.days[1]).toMatchObject({ mark: "overdue", items: [{ status: "overdue", makeUp: true }] }); // verschoben, aber auch vorbei
    expect(current.days[2]).toMatchObject({ mark: "planned", items: [{ status: "planned" }] }); // heute zählt nicht als vorbei
  });

  it("künftige Wochen: nur Tage mit festem Wochentag", () => {
    const [, , next] = buildCalendar(base);
    expect(next.days[0].items.map((i) => i.label)).toEqual(["Push"]);
    expect(next.days[3].items.map((i) => i.label)).toEqual(["Pull"]);
    expect(next.days.flatMap((d) => d.items).some((i) => i.label === "Beine")).toBe(false);
  });

  it("übersprungene Tage sind markiert, laufende Trainings ohne Link", () => {
    const weeks = buildCalendar({
      ...base,
      weeksBack: 0,
      weeksAhead: 0,
      trainedDayIds: new Set(),
      slots: [{ dayId: "push", date: "2026-12-14", state: "skipped" }],
      sessions: [{ id: "s9", name: "Push", status: "in_progress", date: "2026-12-16", finalized: false }],
    });
    expect(weeks[0].days[0].mark).toBe("skipped");
    expect(weeks[0].days[2].items[0]).toMatchObject({ status: "active", sessionId: null });
  });
});

describe("isoWeek", () => {
  it("rechnet ISO-Kalenderwochen inkl. Jahreswechsel", () => {
    expect(isoWeek("2026-12-16")).toBe(51);
    expect(isoWeek("2026-12-28")).toBe(53);
    expect(isoWeek("2027-01-04")).toBe(1);
    expect(isoWeek("2025-12-29")).toBe(1);
  });
});
