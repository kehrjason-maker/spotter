import { describe, expect, it } from "vitest";
import { strengthOverview } from "../strength";

const s = (date: string, ...sets: [number, number, string?][]) => ({ date, sets: sets.map(([weightKg, reps, type]) => ({ weightKg, reps, rir: null, type })) });

describe("strengthOverview", () => {
  const history = {
    bench: [s("2026-12-05", [85, 8]), s("2026-11-28", [82.5, 8]), s("2026-11-21", [80, 8], [60, 15, "drop"]), s("2026-08-01", [100, 3])],
    pullup: [s("2026-12-04", [0, 9]), s("2026-11-27", [0, 8])],
    plank: [{ date: "2026-12-04", sets: [{ weightKg: 0, reps: 0 }] }],
  };
  const mode = (id: string) => (id === "plank" ? "time" : "load") as "load" | "time";
  const rows = strengthOverview(history, { today: "2026-12-07", weeks: 8, mode });

  it("berechnet Veränderung des geschätzten 1RM im Zeitraum", () => {
    const b = rows.find((r) => r.exerciseId === "bench")!;
    expect(b.sessions).toBe(3);
    expect(b.latestE1rm).toBe(107.7);
    expect(b.startE1rm).toBe(101.3);
    expect(b.changePct).toBeCloseTo(6.3, 1);
    // Bestwert über die gesamte Historie (auch außerhalb des Zeitraums)
    expect(b.bestE1rm).toBe(110);
    expect(b.heaviest).toEqual({ weightKg: 100, reps: 3 });
  });

  it("Drop-Sätze zählen nicht als Arbeitssätze für Rekorde", () => {
    expect(rows.find((r) => r.exerciseId === "bench")!.workingSets).toBe(3);
  });

  it("Körpergewicht: Wiederholungen statt 1RM", () => {
    const p = rows.find((r) => r.exerciseId === "pullup")!;
    expect(p.latestE1rm).toBeNull();
    expect(p.maxReps).toBe(9);
  });

  it("Halteübungen werden ausgelassen", () => {
    expect(rows.some((r) => r.exerciseId === "plank")).toBe(false);
  });
});
