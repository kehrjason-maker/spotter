import { describe, expect, it } from "vitest";
import { deriveWorkoutStatus, summarizeWeek, type WorkoutStatusInput } from "../status";

const planned = [
  { plannedExerciseId: "a", sets: 3 },
  { plannedExerciseId: "b", sets: 3 },
  { plannedExerciseId: "c", sets: 4 },
];
const base: WorkoutStatusInput = {
  isSpontaneous: false,
  startedAt: "2026-12-06T10:00:00Z",
  finishedAt: "2026-12-06T11:00:00Z",
  planned,
  performed: [],
};

describe("deriveWorkoutStatus", () => {
  it("geplant, wenn nicht gestartet", () => {
    expect(deriveWorkoutStatus({ ...base, startedAt: null, finishedAt: null }).status).toBe("planned");
  });
  it("übersprungen", () => {
    expect(deriveWorkoutStatus({ ...base, startedAt: null, finishedAt: null, skipped: true }).status).toBe("skipped");
  });
  it("gestartet, solange nicht beendet", () => {
    const r = deriveWorkoutStatus({ ...base, finishedAt: null, performed: [{ plannedExerciseId: "a", completedSets: 2 }] });
    expect(r.status).toBe("in_progress");
    expect(r.countsAsCompleted).toBe(false);
  });
  it("ein einzelner Satz ist NICHT vollständig, sondern teilweise", () => {
    const r = deriveWorkoutStatus({ ...base, performed: [{ plannedExerciseId: "a", completedSets: 1 }] });
    expect(r.status).toBe("partial");
    expect(r.countsAsCompleted).toBe(false);
    expect(r.countsAsTrained).toBe(true);
  });
  it("vollständig ab 90 % der geplanten Sätze", () => {
    const r = deriveWorkoutStatus({
      ...base,
      performed: [
        { plannedExerciseId: "a", completedSets: 3 },
        { plannedExerciseId: "b", completedSets: 3 },
        { plannedExerciseId: "c", completedSets: 3 },
      ],
    });
    expect(r.completionRatio).toBe(0.9);
    expect(r.status).toBe("completed");
  });
  it("Zusatzsätze gleichen fehlende Übungen nicht aus", () => {
    const r = deriveWorkoutStatus({
      ...base,
      performed: [
        { plannedExerciseId: "a", completedSets: 8 },
        { plannedExerciseId: "b", completedSets: 3 },
      ],
    });
    expect(r.status).toBe("partial");
  });
  it("beendet ohne Sätze = abgebrochen", () => {
    expect(deriveWorkoutStatus({ ...base, performed: [] }).status).toBe("aborted");
  });
  it("aktiv abgebrochen bleibt abgebrochen, Sätze zählen aber als trainiert", () => {
    const r = deriveWorkoutStatus({ ...base, abortedByUser: true, performed: [{ plannedExerciseId: "a", completedSets: 3 }] });
    expect(r.status).toBe("aborted");
    expect(r.countsAsTrained).toBe(true);
  });
  it("spontanes Training mit Sätzen = spontan absolviert", () => {
    const r = deriveWorkoutStatus({ ...base, isSpontaneous: true, planned: [], performed: [{ plannedExerciseId: null, completedSets: 5 }] });
    expect(r.status).toBe("completed");
    expect(r.label).toBe("Spontan absolviert");
  });
});

describe("summarizeWeek", () => {
  it("zählt geplante, teilweise, spontane und übersprungene Einheiten konsistent", () => {
    const mk = (input: Partial<WorkoutStatusInput>) => {
      const i = { ...base, ...input };
      return { isSpontaneous: i.isSpontaneous, result: deriveWorkoutStatus(i) };
    };
    const full = planned.map((p) => ({ plannedExerciseId: p.plannedExerciseId, completedSets: p.sets }));
    const week = summarizeWeek(
      [
        mk({ performed: full }),
        mk({ performed: [{ plannedExerciseId: "a", completedSets: 1 }] }),
        mk({ startedAt: null, finishedAt: null, skipped: true }),
        mk({ isSpontaneous: true, planned: [], performed: [{ plannedExerciseId: null, completedSets: 6 }] }),
      ],
      4,
    );
    expect(week).toMatchObject({
      plannedSessions: 4,
      completedPlanned: 1,
      partialPlanned: 1,
      skipped: 1,
      spontaneous: 1,
      adherence: 0.25,
      trainedSessions: 3,
    });
  });
});
