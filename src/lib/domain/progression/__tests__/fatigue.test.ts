import { describe, expect, it } from "vitest";
import { e1rmTrends, fatigueFromHistory, reportedFatigue, type FatigueSessionInput } from "../fatigue";

const row = (date: string, exerciseId: string, weightKg: number, reps: number): FatigueSessionInput => ({ date, exerciseId, sets: [{ weightKg, reps, rir: 2 }] });

describe("e1rmTrends", () => {
  it("bildet je Übung eine Reihe, neueste zuerst, ohne Sätze ohne Gewicht", () => {
    const t = e1rmTrends([row("2026-11-01", "a", 100, 5), row("2026-11-08", "a", 100, 6), row("2026-11-08", "b", 0, 10)]);
    expect(t).toHaveLength(1);
    expect(t[0].exerciseId).toBe("a");
    expect(t[0].e1rmSeries[0]).toBeGreaterThan(t[0].e1rmSeries[1]);
  });
});

describe("reportedFatigue", () => {
  it("braucht zwei Check-ins und rechnet Energie in Ermüdung um", () => {
    expect(reportedFatigue([2, 1])).toBe(4.5);
    expect(reportedFatigue([5, 4])).toBe(1.5);
    expect(reportedFatigue([2])).toBeNull();
    expect(reportedFatigue([2, null])).toBeNull();
  });
});

describe("fatigueFromHistory", () => {
  const dates = ["2026-11-24", "2026-11-20", "2026-11-17", "2026-11-13", "2026-11-10"];
  it("empfiehlt Entlastung, wenn mehrere Übungen zweimal in Folge nachlassen", () => {
    const rows = [
      ...dates.map((d, i) => row(d, "squat", i < 2 ? 90 : 100, 5)),
      ...dates.map((d, i) => row(d, "bench", i < 2 ? 70 : 78, 5)),
      ...dates.map((d) => row(d, "row", 60, 8)),
    ];
    const r = fatigueFromHistory(rows, [4, 4]);
    expect(r.recommendDeload).toBe(true);
    expect(r.decliningExercises.sort()).toEqual(["bench", "squat"]);
  });
  it("berücksichtigt schlechte Tagesform bei einer nachlassenden Übung", () => {
    const rows = [...dates.map((d, i) => row(d, "squat", i < 2 ? 90 : 100, 5)), ...dates.map((d) => row(d, "row", 60, 8))];
    expect(fatigueFromHistory(rows, [4, 5]).recommendDeload).toBe(false);
    expect(fatigueFromHistory(rows, [2, 1]).recommendDeload).toBe(true);
  });
});

describe("e1rmTrends – doppelte Übung", () => {
  it("fasst dieselbe Übung einer Einheit zu einem Wert zusammen", () => {
    const t = e1rmTrends([row("2026-11-01T10:00:00Z", "a", 100, 5), row("2026-11-01T10:00:00Z", "a", 80, 5)]);
    expect(t[0].e1rmSeries).toHaveLength(1);
  });
});
