import { afterEach, describe, expect, it } from "vitest";
import { setCustomExerciseResolver } from "../../exercises/custom-resolver";
import type { Exercise } from "../../exercises/types";
import type { ManualContext } from "../../training/manual";
import { autoCustomSpec, planAutoCustom } from "../auto-custom";
import { buildDraft, summarizeDraft } from "../draft";
import { findCustomByName, importedExerciseName, matchExercise } from "../matching";
import { parsePlanText } from "../text";

const ctx: ManualContext = { equipment: [], sessionMinutes: 60, limitations: [], excludedExerciseIds: [], priorities: [] };

function own(id: string, nameDe: string, archived = false): Exercise {
  return {
    id,
    nameDe,
    nameEn: nameDe,
    synonyms: [],
    primary: ["biceps"],
    secondary: [],
    equipment: ["kettlebell"],
    pattern: "elbow_flexion",
    mechanics: "isolation",
    category: "strength",
    difficulty: 1,
    instructionsDe: null,
    commonMistakesDe: [],
    alternatives: [],
    jointStress: [],
    loadIncrementKg: 4,
    setupMinutes: 0.5,
    source: "custom",
    ...(archived ? { archived: true as const } : {}),
  };
}

afterEach(() => setCustomExerciseResolver({ get: () => undefined, list: () => [] }));

describe("Unbekannte Importübungen als eigene Übung", () => {
  it("Name aus der Quelle, Detail in Klammern, höchstens 60 Zeichen", () => {
    expect(importedExerciseName("Spider Curl · Kurzhantel")).toBe("Spider Curl (Kurzhantel)");
    expect(importedExerciseName("Banana Split")).toBe("Banana Split");
    expect(importedExerciseName("x".repeat(80))).toHaveLength(60);
  });

  it("übernimmt Zielmuskeln nur von einer ähnlichen Übung und nennt sie", () => {
    const spec = autoCustomSpec("Kettlebell Spider Curl");
    expect(spec).toMatchObject({ nameDe: "Kettlebell Spider Curl", equipment: ["kettlebell"], primary: ["biceps"], pattern: "elbow_flexion" });
    expect(spec.borrowedFrom).not.toBeNull();
    expect(spec.note).toMatch(/Zielmuskeln und Bewegung von „.+“ übernommen – bitte prüfen/);
  });

  it("ohne ähnliche Übung bleiben Zielmuskeln unbekannt statt geraten", () => {
    const spec = autoCustomSpec("Banana Split");
    expect(spec).toMatchObject({ nameDe: "Banana Split", primary: [], equipment: [], pattern: "other", borrowedFrom: null });
    expect(spec.note).toMatch(/Zielmuskeln unbekannt – bitte ergänzen/);
  });

  it("legt jeden Namen nur einmal an, auch bei anderer Schreibweise", () => {
    const plan = planAutoCustom(["Banana Split", "banana  split", "Banana Split", "Kettlebell Spider Curl"], []);
    expect(plan.create).toHaveLength(2);
    expect(plan.create[0].sourceNames).toEqual(["Banana Split", "banana  split"]);
    expect(plan.reuse.size).toBe(0);
  });

  it("verwendet vorhandene eigene Übungen gleichen Namens wieder, archivierte werden wiederhergestellt", () => {
    const existing = [own("custom_a", "Spider Curl (Kurzhantel)"), own("custom_b", "Banana Split", true)];
    const plan = planAutoCustom(["Spider Curl · Kurzhantel", "BANANA SPLIT", "Neue Übung XY"], existing);
    expect(plan.reuse.get("Spider Curl · Kurzhantel")).toBe("custom_a");
    expect(plan.reuse.get("BANANA SPLIT")).toBe("custom_b");
    expect(plan.restore).toEqual(["custom_b"]);
    expect(plan.create.map((c) => c.nameDe)).toEqual(["Neue Übung XY"]);
  });

  it("aktive eigene Übung hat Vorrang vor einer archivierten gleichen Namens", () => {
    expect(findCustomByName("Banana Split", [own("custom_old", "Banana Split", true), own("custom_new", "Banana split")])?.id).toBe("custom_new");
  });

  it("Zuordnung erkennt eigene Übungen gleichen Namens (kein Duplikat bei erneutem Import)", () => {
    expect(matchExercise("Banana Split").status).toBe("unmatched");
    const mine = own("custom_banana", "Banana Split");
    setCustomExerciseResolver({ get: (id) => (id === mine.id ? mine : undefined), list: () => [mine] });
    const m = matchExercise("banana split");
    expect(m).toMatchObject({ status: "matched", exerciseId: "custom_banana", confidence: "high" });
    // Katalogübungen bleiben vorrangig
    expect(matchExercise("Bankdrücken (Langhantel)").exerciseId).toBe("barbell_bench_press");
  });

  it("Vorschau: nicht zugeordnete Übungen blockieren nicht mehr und zählen als neue eigene Übungen", () => {
    const draft = buildDraft(parsePlanText("Tag 1\nBankdrücken (Langhantel) 3x8\nBanana Split 3x10\nTag 2\nbanana split 3x12"));
    const s = summarizeDraft(draft, ctx);
    expect(s.unresolved).toBe(2);
    expect(s.newCustom).toEqual(["Banana Split"]);
    expect(s.issues.filter((i) => i.severity === "error")).toEqual([]);
  });
});
