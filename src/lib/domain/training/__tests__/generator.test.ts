import { describe, expect, it } from "vitest";
import { requireExercise } from "../../exercises/catalog";
import { GYM_EQUIPMENT, type Equipment } from "../../exercises/types";
import type { Muscle } from "../../muscles";
import { generatePlan, selectSplit, deriveStyle, assignWeekdays } from "../generator";
import type { GeneratedPlan, TrainingProfile } from "../types";
import { hasBlockingIssues } from "../validate";

const gym: Equipment[] = [...GYM_EQUIPMENT];

function profile(overrides: Partial<TrainingProfile> = {}): TrainingProfile {
  return {
    experience: "intermediate",
    primaryGoal: "muscle_gain",
    daysPerWeek: 4,
    sessionMinutes: 60,
    equipment: gym,
    ...overrides,
  };
}

const vol = (plan: GeneratedPlan, m: Muscle) => plan.volume.find((v) => v.muscle === m)!;
const allExercises = (plan: GeneratedPlan) => plan.days.flatMap((d) => d.exercises);

describe("Split-Auswahl und Stil", () => {
  it("wählt den Split anhand der Trainingstage", () => {
    expect(selectSplit({ daysPerWeek: 2 })).toBe("full_body");
    expect(selectSplit({ daysPerWeek: 3 })).toBe("full_body");
    expect(selectSplit({ daysPerWeek: 4 })).toBe("upper_lower");
    expect(selectSplit({ daysPerWeek: 5 })).toBe("upper_lower_ppl");
    expect(selectSplit({ daysPerWeek: 6 })).toBe("push_pull_legs");
  });

  it("leitet den Trainingsstil aus den Zielen ab", () => {
    expect(deriveStyle({ primaryGoal: "strength" })).toBe("strength");
    expect(deriveStyle({ primaryGoal: "strength", secondaryGoal: "muscle_gain" })).toBe("powerbuilding");
    expect(deriveStyle({ primaryGoal: "muscle_gain", secondaryGoal: "strength" })).toBe("powerbuilding");
    expect(deriveStyle({ primaryGoal: "fat_loss" })).toBe("hypertrophy");
    expect(deriveStyle({ primaryGoal: "general_fitness" })).toBe("general");
  });

  it("verteilt Trainingstage auf bevorzugte Wochentage", () => {
    expect(assignWeekdays(3)).toEqual([0, 2, 4]);
    expect(assignWeekdays(3, [1, 3, 5])).toEqual([1, 3, 5]);
    expect(assignWeekdays(2, [0, 1, 2, 3])).toEqual([0, 2]);
    expect(assignWeekdays(4, [5])).toHaveLength(4);
  });

  it("ergänzt teilweise vorgegebene Ganzkörpertage mit Abstand, auch über die Wochengrenze", () => {
    expect(assignWeekdays(2, [6])).toEqual([3, 6]);
    expect(assignWeekdays(3, [1])).toEqual([1, 4, 6]);
  });
});

describe("Akzeptanz-Szenarien (Spec §26)", () => {
  const scenarios: [string, TrainingProfile][] = [
    ["Anfänger, 3 Tage", profile({ experience: "beginner", daysPerWeek: 3 })],
    ["Fortgeschritten, 4 Tage", profile()],
    ["Brust + Schulter Priorität", profile({ priorities: ["chest", "shoulders"] })],
    ["Bein-Priorität", profile({ priorities: ["quads", "hamstrings"] })],
    ["Kraftfokus", profile({ primaryGoal: "strength" })],
    ["Max. 30 Minuten", profile({ daysPerWeek: 3, sessionMinutes: 30 })],
    ["Eingeschränktes Equipment", profile({ daysPerWeek: 3, equipment: ["dumbbell", "bench", "band"] })],
    ["Ausgeschlossene Übungen", profile({ excludedExerciseIds: ["barbell_bench_press", "back_squat", "deadlift"] })],
    ["6 Tage Erfahren", profile({ experience: "advanced", daysPerWeek: 6, sessionMinutes: 75 })],
    ["5 Tage, Rückenproblem", profile({ daysPerWeek: 5, limitations: ["lower_back"], priorities: ["back"] })],
  ];

  it.each(scenarios)("%s: erzeugt einen gültigen Plan ohne blockierende Fehler", (_name, p) => {
    const plan = generatePlan(p);
    expect(hasBlockingIssues(plan.issues), JSON.stringify(plan.issues)).toBe(false);
    expect(plan.days).toHaveLength(p.daysPerWeek);
    for (const day of plan.days) {
      expect(day.exercises.length).toBeGreaterThan(0);
      expect(day.estimatedMinutes).toBeLessThanOrEqual(p.sessionMinutes + 3);
      const ids = day.exercises.map((e) => e.exerciseId);
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(plan.rationale.length).toBeGreaterThan(0);
  });

  it("erklärt zielspezifisch, warum Fettabbau, Halten und Leistung so geplant sind", () => {
    expect(generatePlan(profile({ primaryGoal: "fat_loss" })).rationale.join(" ")).toMatch(/Kaloriendefizit erhält schweres Training/);
    expect(generatePlan(profile({ primaryGoal: "maintenance" })).rationale.join(" ")).toMatch(/Drittel weniger Sätzen/);
    expect(generatePlan(profile({ primaryGoal: "performance" })).rationale.join(" ")).toMatch(/Ausdauer-, Sprint- oder Sporttraining ist nicht Teil/);
    expect(generatePlan(profile({ primaryGoal: "muscle_gain" })).rationale.join(" ")).not.toMatch(/Kaloriendefizit/);
  });

  it("ist deterministisch (gleiche Eingabe → gleicher Plan)", () => {
    const p = profile({ priorities: ["chest"] });
    expect(generatePlan(p)).toEqual(generatePlan(p));
  });
});

describe("Muskelgruppen-Priorisierung", () => {
  const neutral = generatePlan(profile());
  const upper = generatePlan(profile({ priorities: ["chest", "shoulders"] }));
  const legs = generatePlan(profile({ priorities: ["quads", "hamstrings"] }));

  it("erhöht das Volumen priorisierter Muskeln deutlich gegenüber dem neutralen Plan", () => {
    expect(vol(upper, "chest").effectiveSets).toBeGreaterThanOrEqual(vol(neutral, "chest").effectiveSets + 3);
    expect(vol(upper, "side_delts").effectiveSets).toBeGreaterThanOrEqual(vol(neutral, "side_delts").effectiveSets + 3);
    // Seit Engine 1.3.0 nutzt auch der neutrale Plan freie Zeit; Beine liegen dort schon nahe der Obergrenze.
    expect(vol(legs, "quads").effectiveSets).toBeGreaterThanOrEqual(vol(neutral, "quads").effectiveSets + 2);
    expect(vol(legs, "quads").effectiveSets).toBeGreaterThanOrEqual(vol(legs, "quads").targetSets * 0.9);
    expect(vol(legs, "hamstrings").effectiveSets).toBeGreaterThanOrEqual(vol(neutral, "hamstrings").effectiveSets + 3);
  });

  it("unterschiedliche Prioritäten führen zu messbar unterschiedlichen Plänen", () => {
    expect(vol(upper, "chest").effectiveSets).toBeGreaterThan(vol(legs, "chest").effectiveSets);
    expect(vol(legs, "quads").effectiveSets).toBeGreaterThan(vol(upper, "quads").effectiveSets);
    const ids = (p: GeneratedPlan) => allExercises(p).map((e) => `${e.exerciseId}:${e.sets}`).sort().join();
    expect(ids(upper)).not.toEqual(ids(legs));
  });

  it("erhöht bei Bedarf die Frequenz priorisierter kleiner Muskeln", () => {
    expect(vol(upper, "side_delts").frequency).toBeGreaterThan(vol(neutral, "side_delts").frequency);
  });

  it("platziert priorisierte Übungen am Anfang der relevanten Einheiten", () => {
    for (const day of upper.days) {
      if (day.kind !== "upper") continue;
      expect(day.exercises[0].isPriority).toBe(true);
      // Grundübungen (Verbund) dürfen zwischen den Prioritäten stehen, übrige Extras erst danach.
      const isExtra = (e: (typeof day.exercises)[number]) => !e.isPriority && requireExercise(e.exerciseId).mechanics === "isolation";
      const firstExtra = day.exercises.findIndex(isExtra);
      const lastPriority = day.exercises.map((e) => e.isPriority).lastIndexOf(true);
      if (firstExtra !== -1) expect(lastPriority).toBeLessThan(firstExtra);
    }
    for (const day of legs.days) {
      if (day.kind !== "lower") continue;
      expect(requireExercise(day.exercises[0].exerciseId).primary.some((m) => m === "quads" || m === "hamstrings")).toBe(true);
    }
  });

  it("hält Mindestvolumen für nicht priorisierte große Muskelgruppen", () => {
    for (const m of ["lats", "upper_back", "quads", "hamstrings"] as Muscle[]) {
      expect(vol(upper, m).effectiveSets).toBeGreaterThanOrEqual(4);
    }
    for (const m of ["chest", "lats", "upper_back"] as Muscle[]) {
      expect(vol(legs, m).effectiveSets).toBeGreaterThanOrEqual(4);
    }
  });

  it("begründet die Priorisierung im Plan", () => {
    expect(upper.rationale.join(" ")).toMatch(/Priorität Brust, Schultern/);
    expect(neutral.rationale.join(" ")).not.toMatch(/Priorität/);
  });
});

describe("Randbedingungen", () => {
  it("respektiert verfügbares Equipment", () => {
    const eq: Equipment[] = ["dumbbell", "bench", "band"];
    const plan = generatePlan(profile({ daysPerWeek: 3, equipment: eq }));
    const allowed = new Set<Equipment>([...eq, "bodyweight"]);
    for (const pe of allExercises(plan)) {
      for (const e of requireExercise(pe.exerciseId).equipment) expect(allowed.has(e)).toBe(true);
    }
  });

  it("verwendet keine ausgeschlossenen Übungen", () => {
    const excluded = ["barbell_bench_press", "back_squat", "deadlift", "pull_up"];
    const plan = generatePlan(profile({ excludedExerciseIds: excluded }));
    for (const pe of allExercises(plan)) expect(excluded).not.toContain(pe.exerciseId);
  });

  it("vermeidet Übungen, die angegebene Gelenkeinschränkungen belasten", () => {
    const plan = generatePlan(profile({ limitations: ["lower_back", "shoulder"] }));
    for (const pe of allExercises(plan)) {
      const stress = requireExercise(pe.exerciseId).jointStress;
      expect(stress).not.toContain("lower_back");
      expect(stress).not.toContain("shoulder");
    }
  });

  it("bevorzugt vom Nutzer gewünschte Übungen", () => {
    const plan = generatePlan(profile({ preferredExerciseIds: ["dumbbell_bench_press", "leg_press"] }));
    const ids = allExercises(plan).map((e) => e.exerciseId);
    expect(ids).toContain("dumbbell_bench_press");
    expect(ids).toContain("leg_press");
  });

  it("passt 30-Minuten-Einheiten ins Zeitbudget und weist auf Begrenzung hin", () => {
    const plan = generatePlan(profile({ daysPerWeek: 3, sessionMinutes: 30 }));
    for (const d of plan.days) expect(d.estimatedMinutes).toBeLessThanOrEqual(33);
    expect(plan.issues.some((i) => i.code === "limited_by_time")).toBe(true);
    // Auch bei knapper Zeit werden Ober- und Unterkörper trainiert
    expect(vol(plan, "quads").effectiveSets).toBeGreaterThan(0);
    expect(vol(plan, "chest").effectiveSets).toBeGreaterThan(0);
  });

  it("nutzt bei Kraftfokus niedrige Wiederholungsbereiche für Hauptübungen", () => {
    const plan = generatePlan(profile({ primaryGoal: "strength" }));
    // Die erste Hauptübung jedes Tages ist der Kraftschwerpunkt (wenige Wiederholungen).
    const mains = plan.days.map((d) => d.exercises.find((e) => requireExercise(e.exerciseId).strengthMain)).filter((e) => e !== undefined);
    expect(mains.length).toBeGreaterThan(0);
    for (const m of mains) expect(m.repMax).toBeLessThanOrEqual(6);
    const hyper = generatePlan(profile());
    const hyperMax = Math.min(...allExercises(hyper).map((e) => e.repMax));
    expect(hyperMax).toBeGreaterThanOrEqual(10);
  });

  it("verwendet für Einsteiger weniger komplexe Übungen und höheres RIR", () => {
    const plan = generatePlan(profile({ experience: "beginner", daysPerWeek: 3 }));
    for (const pe of allExercises(plan)) {
      expect(requireExercise(pe.exerciseId).difficulty).toBeLessThan(3);
      expect(pe.targetRir).toBeGreaterThanOrEqual(2);
    }
  });

  it("hält die Satzanzahl pro Übung in einem sinnvollen Bereich", () => {
    for (const days of [2, 3, 4, 5, 6]) {
      const plan = generatePlan(profile({ daysPerWeek: days, priorities: ["back", "biceps"] }));
      for (const pe of allExercises(plan)) {
        expect(pe.sets).toBeGreaterThanOrEqual(2);
        expect(pe.sets).toBeLessThanOrEqual(4);
      }
    }
  });
});

describe("Regression Live-Test: Grundabdeckung vor Prioritäts-Extras", () => {
  const plan = generatePlan(profile({ primaryGoal: "strength", daysPerWeek: 4, sessionMinutes: 60, priorities: ["chest", "shoulders", "biceps"] }));
  const patterns = (d: GeneratedPlan["days"][number]) => d.exercises.map((e) => requireExercise(e.exerciseId).pattern);

  it("behält Langhantel-Bankdrücken als schweren Kraftschwerpunkt", () => {
    for (const d of plan.days.filter((x) => x.kind === "upper")) {
      expect(d.exercises[0].exerciseId).toBe("barbell_bench_press");
      expect(d.exercises[0].repMax).toBeLessThanOrEqual(6);
    }
  });

  it("streicht Rudern und Latziehen nicht: jede Oberkörper-Einheit hat horizontales und vertikales Ziehen", () => {
    for (const d of plan.days.filter((x) => x.kind === "upper")) {
      expect(patterns(d)).toContain("horizontal_pull");
      expect(patterns(d)).toContain("vertical_pull");
    }
  });

  it("deckt Drücken, Ziehen und Beine ab und hält das Zeitbudget", () => {
    const all = plan.days.flatMap(patterns);
    for (const p of ["horizontal_push", "horizontal_pull", "vertical_pull", "squat", "hinge"]) expect(all).toContain(p);
    for (const m of ["lats", "upper_back", "quads", "hamstrings"] as Muscle[]) expect(vol(plan, m).effectiveSets).toBeGreaterThanOrEqual(6);
    for (const d of plan.days) expect(d.estimatedMinutes).toBeLessThanOrEqual(60);
  });

  it("verteilt danach Extrasätze auf die Prioritäten", () => {
    for (const m of ["chest", "side_delts", "biceps"] as Muscle[]) {
      expect(allExercises(plan).some((e) => e.targetMuscle === m && e.isPriority)).toBe(true);
      expect(vol(plan, m).effectiveSets).toBeGreaterThanOrEqual(vol(plan, "triceps").effectiveSets);
    }
  });

  it("deckt Ziehen auch bei Ganzkörper- und Push/Pull/Beine-Plänen ab", () => {
    for (const days of [3, 5, 6]) {
      const p = generatePlan(profile({ primaryGoal: "strength", daysPerWeek: days, sessionMinutes: 45, priorities: ["chest", "shoulders", "biceps"] }));
      const all = p.days.flatMap(patterns);
      for (const pat of ["horizontal_push", "horizontal_pull", "vertical_pull", "squat", "hinge"]) expect(all).toContain(pat);
    }
  });
});

describe("Fokus-Audit 2026-12-07 (Engine 1.3.0)", () => {
  const patternOf = (id: string) => requireExercise(id).pattern;

  it("nutzt bei 6 × 60 Minuten die Zeit: keine Einheit unter 35 Minuten, jeder Pull-Tag mit mindestens 4 Übungen", () => {
    const plan = generatePlan(profile({ daysPerWeek: 6, priorities: ["shoulders"] }));
    for (const d of plan.days) expect(d.estimatedMinutes).toBeGreaterThanOrEqual(35);
    for (const d of plan.days.filter((x) => x.kind === "pull")) expect(d.exercises.length).toBeGreaterThanOrEqual(4);
  });

  it("lässt bei 3 × 60 Minuten Arme und Waden nicht auf null fallen", () => {
    const plan = generatePlan(profile({ daysPerWeek: 3 }));
    const direct = (m: Muscle) => vol(plan, m).directSets;
    expect(direct("calves")).toBeGreaterThanOrEqual(2);
    expect(direct("triceps") + direct("biceps")).toBeGreaterThan(0);
    // Rücken nicht mehr mit deutlich mehr Volumen als die Brust
    expect(vol(plan, "lats").effectiveSets).toBeLessThanOrEqual(vol(plan, "chest").effectiveSets * 1.25);
  });

  it("bündelt bei 3 × 60 Minuten Sätze in weniger Übungen und erhält die Wochenabdeckung", () => {
    const plan = generatePlan(profile({ daysPerWeek: 3 }));
    for (const day of plan.days) {
      expect(day.exercises.length).toBeLessThanOrEqual(7);
      expect(day.estimatedMinutes).toBeLessThanOrEqual(60);
    }
    expect(allExercises(plan).reduce((total, exercise) => total + exercise.sets, 0)).toBeGreaterThanOrEqual(56);
    for (const muscle of ["chest", "lats", "upper_back", "quads", "hamstrings", "biceps", "triceps", "calves", "abs"] as const) {
      expect(vol(plan, muscle).directSets, muscle).toBeGreaterThanOrEqual(2);
    }
  });

  it("bündelt auch über 60 Minuten, ohne Sprung bei einer Minute mehr", () => {
    const sets = (plan: GeneratedPlan) => allExercises(plan).reduce((total, exercise) => total + exercise.sets, 0);
    const at60 = generatePlan(profile({ daysPerWeek: 3, sessionMinutes: 60 }));
    const at61 = generatePlan(profile({ daysPerWeek: 3, sessionMinutes: 61 }));
    for (const day of at61.days) {
      expect(day.exercises.length).toBeLessThanOrEqual(8);
      expect(day.estimatedMinutes).toBeLessThanOrEqual(61);
    }
    expect(sets(at61)).toBeGreaterThanOrEqual(sets(at60));
  });

  it("hält bei Einsteigern auch beim Bündeln höchstens 3 Sätze je Übung und die Wochenabdeckung", () => {
    const plan = generatePlan(profile({ experience: "beginner", daysPerWeek: 3 }));
    for (const exercise of allExercises(plan)) expect(exercise.sets).toBeLessThanOrEqual(3);
    for (const day of plan.days) expect(day.estimatedMinutes).toBeLessThanOrEqual(60);
    for (const muscle of ["chest", "lats", "upper_back", "quads", "hamstrings"] as const) {
      expect(vol(plan, muscle).directSets, muscle).toBeGreaterThanOrEqual(2);
    }
  });

  it("berücksichtigt auch beim Bündeln der Sätze geäußerte Übungswünsche", () => {
    const plan = generatePlan(profile({ daysPerWeek: 3, preferredExerciseIds: ["cable_fly", "leg_extension"] }));
    const ids = allExercises(plan).map((exercise) => exercise.exerciseId);
    expect(ids).toEqual(expect.arrayContaining(["cable_fly", "leg_extension"]));
  });

  it("plant für Fortgeschrittene keine unterstützten Klimmzüge", () => {
    for (const days of [3, 4, 5, 6]) {
      const plan = generatePlan(profile({ daysPerWeek: days }));
      expect(allExercises(plan).some((pe) => requireExercise(pe.exerciseId).loadMode === "assisted")).toBe(false);
    }
  });

  it("enthält an Bein-/Unterkörpertagen Beinbeugen zusätzlich zur Hüftstreckung", () => {
    for (const days of [4, 5, 6]) {
      const plan = generatePlan(profile({ daysPerWeek: days }));
      for (const d of plan.days.filter((x) => x.kind === "lower" || x.kind === "legs")) {
        const patterns = d.exercises.map((e) => patternOf(e.exerciseId));
        expect(patterns).toContain("knee_flexion");
        expect(patterns).toContain("hinge");
      }
    }
  });

  it("enthält beim Kraftziel Kniebeuge, Bankdrücken, Kreuzheben und Schulterdrücken (schwer)", () => {
    for (const experience of ["beginner", "intermediate"] as const) {
      for (const days of [3, 4]) {
        const plan = generatePlan(profile({ primaryGoal: "strength", experience, daysPerWeek: days, sessionMinutes: 45 }));
        const heavy = new Set(allExercises(plan).filter((pe) => pe.repMax <= 6).map((pe) => pe.exerciseId));
        for (const id of ["back_squat", "barbell_bench_press", "deadlift", "overhead_press"]) expect(heavy, `${experience} ${days}× ${id}`).toContain(id);
        // Schweres Kreuzheben höchstens einmal pro Woche
        expect(allExercises(plan).filter((pe) => pe.exerciseId === "deadlift").length).toBeLessThanOrEqual(1);
        // Rudern wird nicht im 3–5er-Bereich geplant
        expect(allExercises(plan).some((pe) => pe.exerciseId === "barbell_row" && pe.repMax <= 6)).toBe(false);
        // Schwere Sätze stehen vorn
        for (const d of plan.days) {
          const firstLight = d.exercises.findIndex((e) => e.repMax > 6);
          const lastHeavy = d.exercises.map((e) => e.repMax <= 6).lastIndexOf(true);
          if (firstLight >= 0 && lastHeavy >= 0) expect(lastHeavy).toBeLessThan(firstLight);
        }
      }
    }
  });

  it("gibt Restzeit zuerst priorisierten Muskeln", () => {
    const neutral = generatePlan(profile({ daysPerWeek: 5, sessionMinutes: 75 }));
    const prio = generatePlan(profile({ daysPerWeek: 5, sessionMinutes: 75, priorities: ["biceps"] }));
    expect(vol(prio, "biceps").effectiveSets).toBeGreaterThan(vol(neutral, "biceps").effectiveSets);
  });
});
