import { describe, expect, it } from "vitest";
import { EXERCISES } from "../../exercises/catalog";
import { searchExercises } from "../../exercises/search";
import { editDistance, matchScore, normalize } from "../fuzzy";

const top = (q: string) => searchExercises(q)[0]?.id;

describe("Normalisierung & Distanz", () => {
  it("normalisiert Umlaute und Sonderzeichen", () => {
    expect(normalize("Langhantel-Bankdrücken")).toBe("langhantel bankdruecken");
    expect(normalize("Fuß  Straße")).toBe("fuss strasse");
  });
  it("berechnet Editierdistanz inkl. Vertauschung", () => {
    expect(editDistance("bench", "bnech")).toBe(1);
    expect(editDistance("squat", "sqaut")).toBe(1);
    expect(editDistance("abc", "xyz")).toBe(3);
  });
  it("liefert 0 bei fehlendem Token", () => {
    expect(matchScore("bench zebra", "Bench Press")).toBe(0);
  });
});

describe("Übungssuche", () => {
  it.each([
    ["Bankdrücken", "barbell_bench_press"],
    ["bench press", "barbell_bench_press"],
    ["Langhantel-Bankdrücken", "barbell_bench_press"],
    ["bankdruecken", "barbell_bench_press"],
    ["bnakdrücken", "barbell_bench_press"],
    ["Kniebeuge", "back_squat"],
    ["squat", "back_squat"],
    ["Klimmzug", "pull_up"],
    ["latzug", "lat_pulldown"],
    ["seitheben", "dumbbell_lateral_raise"],
    ["RDL", "romanian_deadlift"],
    ["kreuzheben", "deadlift"],
    ["beinpresse", "leg_press"],
  ])("%s → %s", (q, id) => {
    expect(top(q)).toBe(id);
  });

  it("liefert für Unsinn keine Treffer", () => {
    expect(searchExercises("xqzvw")).toHaveLength(0);
  });

  it("bevorzugt häufig genutzte Übungen bei ähnlicher Relevanz", () => {
    const rank = (usage?: Record<string, number>) => searchExercises("curl", { usage }).findIndex((e) => e.id === "hammer_curl");
    expect(rank({ hammer_curl: 50 })).toBeLessThan(rank());
  });
});

describe("Katalog-Integrität", () => {
  it("hat eindeutige IDs und vollständige Pflichtfelder", () => {
    const ids = new Set<string>();
    for (const e of EXERCISES) {
      expect(ids.has(e.id), e.id).toBe(false);
      ids.add(e.id);
      expect(e.nameDe && e.nameEn && e.instructionsDe, e.id).toBeTruthy();
      expect(e.equipment.length, e.id).toBeGreaterThan(0);
      if (e.category === "strength") expect(e.commonMistakesDe.length, e.id).toBeGreaterThan(0);
    }
  });
  it("verweist nur auf existierende Alternativen", () => {
    const ids = new Set(EXERCISES.map((e) => e.id));
    for (const e of EXERCISES) for (const a of e.alternatives) expect(ids.has(a), `${e.id} → ${a}`).toBe(true);
  });
});
