import { describe, expect, it } from "vitest";
import { setComparison } from "../set-compare";

const rec = (kind: string, targets: { weightKg: number | null; reps: number }[]) => ({ id: "r", kind, reason: "", targets });

describe("setComparison", () => {
  it("zeigt letzte Leistung und Ziel für denselben Satz", () => {
    const ex = {
      previous: [
        { weightKg: 40, reps: 8, type: "warmup" as const },
        { weightKg: 80, reps: 8 },
        { weightKg: 80, reps: 7 },
      ],
      recommendation: rec("increase_weight", [
        { weightKg: 82.5, reps: 8 },
        { weightKg: 82.5, reps: 8 },
      ]),
    };
    expect(setComparison(ex, 0, "load")).toEqual({ last: "80 kg × 8", target: "82,5 kg × 8" });
    // Aufwärmsätze zählen nicht mit: Satz 2 vergleicht mit dem zweiten Arbeitssatz.
    expect(setComparison(ex, 1, "load")).toEqual({ last: "80 kg × 7", target: "82,5 kg × 8" });
  });

  it("erfindet nichts: ohne Vergleichsdaten kein Wert, erste Einheit ohne Ziel", () => {
    expect(setComparison({ previous: [], recommendation: null }, 0, "load")).toEqual({ last: null, target: null });
    expect(setComparison({ previous: [], recommendation: rec("first_session", [{ weightKg: null, reps: 10 }]) }, 0, "load")).toEqual({ last: null, target: null });
    // Mehr Sätze als beim letzten Mal bzw. in der Empfehlung: für den zusätzlichen Satz nichts behaupten.
    const ex = { previous: [{ weightKg: 60, reps: 10 }], recommendation: rec("hold", [{ weightKg: 60, reps: 10 }]) };
    expect(setComparison(ex, 1, "load")).toEqual({ last: null, target: null });
  });

  it("Körpergewicht, Unterstützung und Zeit", () => {
    expect(setComparison({ previous: [{ weightKg: null, reps: 12 }], recommendation: rec("increase_reps", [{ weightKg: null, reps: 13 }]) }, 0, "load")).toEqual({
      last: "12 Wdh.",
      target: "13 Wdh.",
    });
    expect(setComparison({ previous: [{ weightKg: 20, reps: 8 }], recommendation: rec("increase_weight", [{ weightKg: 15, reps: 8 }]) }, 0, "assisted")).toEqual({
      last: "20 kg Hilfe × 8",
      target: "15 kg Hilfe × 8",
    });
    // Zeit: letzte Dauer ja, ein Ziel leitet die Engine dafür nicht ab.
    expect(setComparison({ previous: [{ weightKg: null, reps: 0, durationSeconds: 45 }], recommendation: null }, 0, "time")).toEqual({ last: "45 s", target: null });
  });
});
