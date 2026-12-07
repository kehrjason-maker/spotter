import { describe, expect, it } from "vitest";
import { weightInsight } from "../insights";

const logs = (dates: string[]) => dates.map((date, i) => ({ date, weightKg: 80 - i * 0.1 }));

describe("weightInsight", () => {
  it("nennt fehlende Messungen statt einer erfundenen Restdauer", () => {
    const r = weightInsight(logs(["2026-12-07"]), null, "2026-12-07");
    expect(r.id).toBe("collecting");
    expect(r.text).not.toMatch(/Noch etwa/);
    expect(r.text).toContain("Messungen über 14 Tage und mindestens 6 Messungen");
    expect(r.basis).toBe("1 Messung bisher.");
  });

  it("nennt nur die fehlende Anzahl, wenn der Zeitraum reicht", () => {
    const r = weightInsight(logs(["2026-11-20", "2026-11-28", "2026-12-06"]), null, "2026-12-07");
    expect(r.text).toContain("mindestens 6 Messungen");
    expect(r.text).not.toContain("über 14 Tage");
    expect(r.basis).toBe("3 Messungen über 18 Tage.");
  });

  it("bewertet den Trend erst mit genug Messungen", () => {
    const dates = Array.from({ length: 15 }, (_, i) => new Date(Date.parse("2026-11-23T00:00:00Z") + i * 86_400_000).toISOString().slice(0, 10));
    const r = weightInsight(logs(dates), null, "2026-12-07");
    expect(r.id).toBe("trend");
  });
});
