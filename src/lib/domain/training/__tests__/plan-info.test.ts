import { describe, expect, it } from "vitest";
import { cleanPlanName, copyName, disambiguate, generatedPlanName, planFacts, planFactsLine, planWeek } from "../plan-info";

describe("Plannamen", () => {
  it("generierte Pläne heißen nach ihrer Struktur", () => {
    expect(generatedPlanName("upper_lower", 4)).toBe("Oberkörper / Unterkörper · 4 Tage");
    expect(generatedPlanName("full_body", 1)).toBe("Ganzkörper · 1 Tag");
  });
  it("entfernt gestapelte „(angepasst)“-Zusätze", () => {
    expect(cleanPlanName("Mein Trainingsplan (angepasst) (angepasst)")).toBe("Mein Trainingsplan");
    expect(cleanPlanName("Plan")).toBe("Plan");
  });
  it("vergibt freie Kopienamen", () => {
    expect(copyName("PPL", ["PPL"])).toBe("PPL (Kopie)");
    expect(copyName("PPL", ["PPL", "PPL (Kopie)"])).toBe("PPL (Kopie 2)");
    expect(copyName("PPL (Kopie)", ["PPL", "PPL (Kopie)"])).toBe("PPL (Kopie 2)");
  });
});

describe("planFacts", () => {
  const day = (name: string, prio = false) => ({ name, weekday: null, exercises: [{ is_priority: prio, target_muscle: "chest" }] });
  const sum = (minutes: number) => ({ exercises: 5, workingSets: 15, minutes });
  it("Ziel, Tage, Dauer und Prioritäten aus Generator-Angaben", () => {
    const f = planFacts({
      split: "upper_lower",
      generatorInput: { primaryGoal: "muscle_gain", priorities: ["chest", "shoulders"] },
      days: [day("Oberkörper A"), day("Unterkörper A"), day("Oberkörper B"), day("Unterkörper B")],
      summaries: [sum(50), sum(65), sum(55), sum(60)],
    });
    expect(f).toEqual({ goal: "Muskelaufbau", structure: "Oberkörper / Unterkörper", daysPerWeek: 4, minutes: "50–65 min", priorities: ["Brust", "Schultern"] });
    expect(planFactsLine(f)).toBe("Muskelaufbau · 4 Tage/Woche · 50–65 min");
  });
  it("eigene Pläne: Tagesnamen als Struktur, Prioritäten aus markierten Übungen, kein erfundenes Ziel", () => {
    const f = planFacts({ split: "custom", generatorInput: null, days: [day("Push", true), day("Pull"), day("Beine")], summaries: [sum(45)] });
    expect(f.goal).toBeNull();
    expect(f.structure).toBe("Push · Pull · Beine");
    expect(f.priorities).toEqual(["Brust"]);
    expect(planFactsLine(f)).toBe("3 Tage/Woche · ca. 45 min");
  });
});

describe("disambiguate", () => {
  it("unterscheidet gleichnamige Pläne nach Datum und bei gleichem Tag nach Uhrzeit", () => {
    const m = disambiguate(
      [
        { id: "a", name: "Mein Trainingsplan", createdAt: "2026-12-07T08:00:00Z" },
        { id: "b", name: "Mein Trainingsplan", createdAt: "2026-12-07T09:30:00Z" },
        { id: "c", name: "mein trainingsplan", createdAt: "2026-12-05T09:30:00Z" },
        { id: "d", name: "Anderer", createdAt: "2026-12-07T09:30:00Z" },
      ],
      "Europe/Berlin",
    );
    expect(m.get("a")).toBe("vom 07.12.2026, 09:00 Uhr");
    expect(m.get("b")).toBe("vom 07.12.2026, 10:30 Uhr");
    expect(m.get("c")).toBe("vom 05.12.2026");
    expect(m.get("d")).toBeNull();
  });
});

describe("planWeek", () => {
  it("zählt Kalenderwochen ab dem Planstart (Montag bis Sonntag)", () => {
    // 2026-12-06 ist ein Sonntag, 2026-12-07 ein Montag.
    expect(planWeek("2026-12-06", "2026-12-06")).toBe(1);
    expect(planWeek("2026-12-06", "2026-12-07")).toBe(2);
    expect(planWeek("2026-12-07", "2026-12-13")).toBe(1);
    expect(planWeek("2026-12-07", "2026-12-21")).toBe(3);
    expect(planWeek("2026-12-10", "2026-12-01")).toBe(1);
  });
});
