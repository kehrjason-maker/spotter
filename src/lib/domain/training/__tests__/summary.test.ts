import { describe, expect, it } from "vitest";
import { daySummary, daySummaryText, planMinutesText } from "../summary";

const ex = (sets: number, rest = 120, warmup = 0) => ({ exercise_id: "x", sets, rep_min: 6, rep_max: 10, target_rir: 2, rest_seconds: rest, warmup_sets: warmup });

describe("daySummary", () => {
  it("zählt Übungen und Arbeitssätze ohne Aufwärmsätze", () => {
    const s = daySummary([ex(3, 120, 2), ex(4)], () => ({ setupMinutes: 1, unilateral: false }));
    expect(s.exercises).toBe(2);
    expect(s.workingSets).toBe(7);
    // 5 Aufwärmen + (2×1,25 + 3×0,75 + 2×2 + 1 + 1) + (4×0,75 + 3×2 + 1 + 1) = 5 + 10,75 + 11 = 26,75 → 25
    expect(s.minutes).toBe(25);
  });
  it("leerer Tag hat keine Dauer", () => {
    expect(daySummary([], () => undefined)).toEqual({ exercises: 0, workingSets: 0, minutes: 0 });
  });
  it("formatiert Einzahl und Spannen", () => {
    expect(daySummaryText({ exercises: 1, workingSets: 1, minutes: 10 })).toBe("1 Übung · 1 Satz · ca. 10 min");
    expect(planMinutesText([{ exercises: 1, workingSets: 1, minutes: 50 }, { exercises: 1, workingSets: 1, minutes: 65 }])).toBe("50–65 min");
    expect(planMinutesText([])).toBeNull();
  });
});
