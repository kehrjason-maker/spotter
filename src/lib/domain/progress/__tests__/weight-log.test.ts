import { describe, expect, it } from "vitest";
import { weightTrend } from "@/lib/domain/nutrition/adaptive";
import { daysAgoText, rateTone, weightExtremes, weightLogRows } from "../weight-log";

describe("weightLogRows", () => {
  it("liefert neueste zuerst mit Trend und Wochenrate erst ab 7 Tagen Abstand", () => {
    const trend = weightTrend([
      { date: "2026-12-01", weightKg: 80 },
      { date: "2026-12-04", weightKg: 80.4 },
      { date: "2026-12-08", weightKg: 81 },
    ]);
    const rows = weightLogRows(trend);
    expect(rows.map((r) => r.date)).toEqual(["2026-12-08", "2026-12-04", "2026-12-01"]);
    expect(rows[0].trendKg).toBe(trend[2].trendKg);
    expect(rows[1].weeklyRateKg).toBeNull();
    expect(rows[2].weeklyRateKg).toBeNull();
    // 7 Tage nach dem ersten Punkt: (Trend heute − Trend am 1.12.) / 7 × 7
    expect(rows[0].weeklyRateKg).toBeCloseTo(trend[2].trendKg - trend[0].trendKg, 2);
    expect(rows[0].weeklyRateKg!).toBeGreaterThan(0);
  });

  it("keine Wochenrate, wenn die letzte Vergleichsmessung über 21 Tage zurückliegt", () => {
    const rows = weightLogRows(
      weightTrend([
        { date: "2026-11-01", weightKg: 80 },
        { date: "2026-12-01", weightKg: 79 },
      ]),
    );
    expect(rows[0].weeklyRateKg).toBeNull();
  });

  it("rechnet die Rate auf eine Woche um (14 Tage Abstand)", () => {
    const trend = [
      { date: "2026-12-01", weightKg: 80, trendKg: 80 },
      { date: "2026-12-15", weightKg: 79, trendKg: 79 },
    ];
    expect(weightLogRows(trend)[0].weeklyRateKg).toBe(-0.5);
  });
});

describe("weightExtremes", () => {
  it("findet Höchst- und Tiefstwert mit Tagen seitdem, jüngste bei Gleichstand", () => {
    const r = weightExtremes(
      [
        { date: "2026-12-01", weightKg: 81 },
        { date: "2026-12-05", weightKg: 79 },
        { date: "2026-12-10", weightKg: 81 },
      ],
      "2026-12-18",
    );
    expect(r?.max).toEqual({ kg: 81, date: "2026-12-10", daysAgo: 8 });
    expect(r?.min).toEqual({ kg: 79, date: "2026-12-05", daysAgo: 13 });
  });
  it("ohne Messungen null", () => {
    expect(weightExtremes([], "2026-12-18")).toBeNull();
  });
});

describe("rateTone", () => {
  it("richtet sich nach dem Ziel", () => {
    expect(rateTone(-0.4, -0.5)).toBe("toward");
    expect(rateTone(0.3, -0.5)).toBe("away");
    expect(rateTone(0.3, 0.25)).toBe("toward");
    expect(rateTone(0.3, 0)).toBe("neutral");
    expect(rateTone(0.3, null)).toBe("neutral");
    expect(rateTone(0.02, -0.5)).toBe("neutral");
    expect(rateTone(null, -0.5)).toBe("neutral");
  });
});

describe("daysAgoText", () => {
  it("formuliert deutsch", () => {
    expect(daysAgoText(0)).toBe("Heute");
    expect(daysAgoText(1)).toBe("Gestern");
    expect(daysAgoText(50)).toBe("Vor 50 Tagen");
  });
});
