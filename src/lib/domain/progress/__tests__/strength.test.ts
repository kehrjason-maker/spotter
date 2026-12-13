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

  describe("Prozentveränderung erst ab genug vergleichbaren Einheiten", () => {
    const agg = (id: string) => strengthOverview(h, { today: "2026-12-10", weeks: 8, mode: () => "load" }).find((r) => r.exerciseId === id)!;
    const h = {
      // Fall aus dem Live-Test: abgebrochene Einheit (50×7) und eine vollständige (75×7)
      smith: [s("2026-12-09", [75, 7]), { ...s("2026-12-02", [50, 7]), aborted: true }],
      two: [s("2026-12-09", [75, 7]), s("2026-12-02", [50, 7])],
      three: [s("2026-12-09", [80, 7]), s("2026-12-02", [77.5, 7]), s("2026-11-25", [75, 7])],
      threeWithAbort: [s("2026-12-09", [80, 7]), { ...s("2026-12-05", [40, 5]), aborted: true }, s("2026-12-02", [77.5, 7]), s("2026-11-25", [75, 7])],
    };

    it("zeigt bei 2 Einheiten keinen Prozentwert, obwohl beide ein 1RM haben", () => {
      const r = agg("two");
      expect(r.trend.state).toBe("insufficient_data");
      expect(r.changePct).toBeNull();
      expect(r.startE1rm).toBeNull();
      expect(r.latestE1rm).not.toBeNull();
    });

    it("abgebrochene Einheiten zählen nicht als Vergleichswert", () => {
      const r = agg("smith");
      expect(r.changePct).toBeNull();
      expect(r.trend.sessions).toBe(1);
      expect(r.abortedSessions).toBe(1);
      // Häufigkeit und Bestwerte enthalten die tatsächlich geleisteten Sätze weiterhin
      expect(r.sessions).toBe(2);
    });

    it("ab 3 vergleichbaren Einheiten: Veränderung zwischen erster und letzter", () => {
      const r = agg("three");
      expect(r.trend.state).not.toBe("insufficient_data");
      expect(r.changePct).toBeCloseTo(((agg("three").latestE1rm! - r.startE1rm!) / r.startE1rm!) * 100, 0);
      expect(r.changePct!).toBeGreaterThan(0);
    });

    it("eine abgebrochene Einheit dazwischen verändert weder Trend noch Prozentwert", () => {
      const a = agg("three");
      const b = agg("threeWithAbort");
      expect(b.changePct).toBe(a.changePct);
      expect(b.trend).toEqual(a.trend);
      expect(b.sessions).toBe(4);
    });
  });
});

it("zeichnet Arbeitssätze chronologisch ohne Abbrüche oder Aufwärmsätze", () => {
  const [row] = strengthOverview({bench: [
    s("2026-12-05", [85, 8], [100, 1, "warmup"]),
    {...s("2026-12-04", [90, 8]), aborted: true},
    s("2026-12-03", [80, 8]),
  ]}, {today:"2026-12-07", weeks:8, mode:() => "load"});
  expect(row.points).toEqual([
    {date:"2026-12-03", load:80, reps:8, estimate:101.3},
    {date:"2026-12-05", load:85, reps:8, estimate:107.7},
  ]);
});
