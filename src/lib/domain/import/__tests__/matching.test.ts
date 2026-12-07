import { readFileSync } from "node:fs";
import type { ManualContext } from "../../training/manual";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseAlphaProgressionHtml } from "../alpha-progression";
import { buildDraft, draftToManualDays, summarizeDraft } from "../draft";
import { matchExercise } from "../matching";
import { applyProposals, optimizePlan, type OptimizeProfile } from "../optimize";
import { parsePlanText } from "../text";

const ctx: ManualContext = { equipment: [], sessionMinutes: 60, limitations: [], excludedExerciseIds: [], priorities: [] };

describe("Übungszuordnung", () => {
  it.each([
    ["Bench Press", "barbell_bench_press"],
    ["Barbell Bench Press", "barbell_bench_press"],
    ["Langhantel-Bankdrücken", "barbell_bench_press"],
    ["Bankdrücken (Langhantel)", "barbell_bench_press"],
    ["Kurzhantel-Bankdrücken", "dumbbell_bench_press"],
    ["Bench Press (Dumbbell)", "dumbbell_bench_press"],
    ["KH-Bankdrücken", "dumbbell_bench_press"],
    ["Incline Bench Press (Dumbbell)", "incline_dumbbell_press"],
    ["Schrägbankdrücken (Kurzhantel)", "incline_dumbbell_press"],
    ["Bankdrücken · Multipresse", "smith_bench_press"],
    ["Squat (Langhantel)", "back_squat"],
    ["Kniebeugen", "back_squat"],
    ["Rumänisches Kreuzheben (Kurzhantel)", "dumbbell_romanian_deadlift"],
    ["Romanian Deadlift (Barbell)", "romanian_deadlift"],
    ["Latzug (Kabelzug)", "lat_pulldown"],
    ["Seitheben · Kabelzug", "cable_lateral_raise"],
    ["Lateral Raise (Dumbbell)", "dumbbell_lateral_raise"],
    ["Beinbeugen im Sitzen · Maschine", "seated_leg_curl"],
    ["Crunches im Knien · Kabelzug", "cable_crunch"],
    ["Pull Up (Assisted)", "assisted_pull_up"],
    ["Klimmzüge", "pull_up"],
    ["Einarmiges Rudern · Kurzhanteln", "dumbbell_row"],
    ["Hyperextensions · Körpergewicht", "back_extension"],
    ["Hammer Curl (Kurzhantel)", "hammer_curl"],
    ["Bizepscurl (Langhantel)", "barbell_curl"],
    ["Leg Press", "leg_press"],
    ["OHP", "overhead_press"],
  ])("%s → %s", (name, id) => {
    const r = matchExercise(name);
    expect(r.status).toBe("matched");
    expect(r.exerciseId).toBe(id);
  });

  it.each([
    // Variante/Equipment fehlt im Katalog: nie automatisch auf eine andere Übung
    "Banana Split",
  ])("%s wird nicht automatisch zugeordnet", (name) => {
    const r = matchExercise(name);
    expect(r.status).not.toBe("matched");
    expect(r.exerciseId).toBeNull();
  });

  it("Langhantel und Kurzhantel werden nie verwechselt", () => {
    for (const n of ["Kurzhantel-Bankdrücken", "Bench Press (Dumbbell)", "Dumbbell Bench Press"]) expect(matchExercise(n).exerciseId).not.toBe("barbell_bench_press");
    for (const n of ["Langhantel-Bankdrücken", "Bench Press (Barbell)"]) expect(matchExercise(n).exerciseId).not.toBe("dumbbell_bench_press");
  });

  it.each([
    // Seit der Bibliothekserweiterung vorhanden: genaue Variante statt Ablehnung
    ["Schulterheben (Kurzhantel)", "dumbbell_shrug"],
    ["Wadenheben sitzend", "seated_calf_raise"],
    ["Seated Calf Raise", "seated_calf_raise"],
    ["Adduktoren · Maschine", "thigh_adductor"],
    ["Bankdrücken eng · Multipresse", "smith_machine_close_grip_bench_press"],
    ["Front Squat (Barbell)", "front_barbell_squat"],
  ])("Bibliothek: %s → %s", (name, id) => {
    const r = matchExercise(name);
    expect(r.status).toBe("matched");
    expect(r.exerciseId).toBe(id);
  });

  it("liefert Vorschläge mit Begründung für unklare Übungen", () => {
    const r = matchExercise("Latzug eng mit Neutralgriff (Kabel)");
    expect(r.candidates[0]?.exerciseId).toBe("neutral_grip_lat_pulldown");
    const lat = r.candidates.find((c) => c.exerciseId === "lat_pulldown");
    expect(lat?.conflict).toMatch(/Variante/);
    expect(matchExercise("Pendulum Squat").exerciseId).toBe("pendulum_squat");
  });
});

describe("Importentwurf", () => {
  it("Alpha Progression: Struktur und Satzanzahl stimmen mit der Quelle überein, fehlende Werte sind markiert", () => {
    const html = readFileSync(join(__dirname, "fixtures/alpha-progression-plan.html"), "utf8");
    const draft = buildDraft(parseAlphaProgressionHtml(html));
    expect(draft.name).toBe("Bullen mächtiger Plan");
    expect(draft.days.map((d) => d.exercises.length)).toEqual([8, 10, 7, 10]);
    expect(draft.days.map((d) => d.exercises.reduce((s, e) => s + e.sets, 0))).toEqual([13, 13, 13, 14]);
    const bench = draft.days[0].exercises[0];
    expect(bench).toMatchObject({ exerciseId: "smith_bench_press", sets: 1, repMin: 10, repMax: 10, targetRir: null });
    expect(bench.filled).toEqual(["rest"]);
    // Kompakt und ohne Doppelungen: Pausen, RIR und Wochentage nur einmal erklärt
    expect(draft.missing).toEqual([
      "Nicht in der Quelle: Übungsnotizen, Trainingsgewichte, Aufwärmsätze, Supersätze.",
      "Pausen: Spotter-Standard bei 35 Übung(en) (unterstrichen).",
      "Ziel-RIR: offen bei 35 Übung(en), legst du bei Bedarf selbst fest.",
      "Wochentage: keine angegeben, Tage sind flexibel.",
    ]);
    const s = summarizeDraft(draft, ctx);
    expect(s.days).toBe(4);
    expect(s.exercises).toBe(35);
    expect(s.unresolved).toBe(0);
    expect(s.issues.some((i) => i.code === "unresolved_exercise")).toBe(false);
  });

  it("ohne Angaben: Standardwerte nur markiert, Supersätze bleiben erhalten", () => {
    const draft = buildDraft(parsePlanText("Push\nA1. Bankdrücken (Langhantel) 3x8\nA2. Seitheben (Kurzhantel) 3x15\nDips"));
    const [a, b, c] = draft.days[0].exercises;
    expect(a.supersetGroup).not.toBeNull();
    expect(a.supersetGroup).toBe(b.supersetGroup);
    expect(c.supersetGroup).toBeNull();
    expect(c.filled).toEqual(["sets", "reps", "rest"]);
    expect(a.filled).toEqual(["rest"]);
  });

  it("RPE wird transparent in RIR umgerechnet", () => {
    const e = buildDraft(parsePlanText("Tag 1\nKniebeugen 3x5 @ RPE 8")).days[0].exercises[0];
    expect(e.targetRir).toBe(2);
    expect(e.info.join(" ")).toMatch(/RPE 8 als RIR 2/);
  });

  it("entfernte und nicht zugeordnete Übungen werden nicht gespeichert", () => {
    const draft = buildDraft(parsePlanText("Tag 1\nBankdrücken (Langhantel) 3x8\nBanana Split 3x10"));
    draft.days[0].exercises[0].removed = true;
    expect(draftToManualDays(draft)[0].exercises).toHaveLength(0);
  });
});

describe("Optimierung durch Spotter", () => {
  const profile: OptimizeProfile = { experience: "intermediate", primaryGoal: "muscle_gain", sessionMinutes: 45, priorities: ["chest"] };
  const draft = buildDraft(
    parsePlanText(`Ganzkörper
Bankdrücken (Langhantel) 1x10 RIR 0, Pause 60s
Kniebeugen 1x10
Latzug 1x10 RIR 2, Pause 120s
Seitheben (Kurzhantel) 5x15 RIR 1, Pause 120s
Beinstrecker 5x15 RIR 1, Pause 120s
Beinbeuger sitzend 5x15 RIR 1, Pause 120s`),
  );

  it("Originalgetreu ändert nichts", () => {
    expect(optimizePlan(draft.days, "original", profile)).toEqual({ proposals: [], findings: [] });
  });

  it("Analyse zeigt nur Befunde", () => {
    const r = optimizePlan(draft.days, "analyze", profile);
    expect(r.proposals).toEqual([]);
    expect(r.findings.length).toBeGreaterThan(0);
  });

  it("Wissenschaftlich: Volumen, RIR und Pausen mit Begründung", () => {
    const r = optimizePlan(draft.days, "science", profile);
    const bench = draft.days[0].exercises[0].key;
    expect(r.proposals.find((p) => p.exerciseKey === bench && p.field === "targetRir")?.to).toBe("RIR 1");
    expect(r.proposals.find((p) => p.exerciseKey === bench && p.field === "restSeconds")?.to).toBe("120 s");
    expect(r.proposals.find((p) => p.exerciseKey === bench && p.field === "sets")).toBeDefined();
    const squat = draft.days[0].exercises[1].key;
    expect(r.proposals.find((p) => p.exerciseKey === squat && p.field === "targetRir")?.from).toBe("unbekannt");
    for (const p of r.proposals) expect(p.reason.length).toBeGreaterThan(20);
  });

  it("Zeit: kürzt nur Isolationsübungen und übernimmt erst nach Bestätigung", () => {
    const r = optimizePlan(draft.days, "time", profile);
    expect(r.proposals.length).toBeGreaterThan(0);
    for (const p of r.proposals) {
      const ex = draft.days[0].exercises.find((e) => e.key === p.exerciseKey)!;
      expect(["dumbbell_lateral_raise", "leg_extension", "seated_leg_curl"]).toContain(ex.exerciseId);
    }
    const before = JSON.stringify(draft.days);
    const applied = applyProposals(draft.days, r.proposals.slice(0, 1));
    expect(JSON.stringify(draft.days)).toBe(before);
    expect(applied[0].exercises.find((e) => e.key === r.proposals[0].exerciseKey)!.info.at(-1)).toMatch(/Von Spotter angepasst/);
  });

  it("Prioritäten: mehr Volumen nur für priorisierte Muskeln", () => {
    const r = optimizePlan(draft.days, "priorities", profile);
    expect(r.proposals.length).toBeGreaterThan(0);
    for (const p of r.proposals) expect(draft.days[0].exercises.find((e) => e.key === p.exerciseKey)!.exerciseId).toBe("barbell_bench_press");
  });
});

describe("Alpha-Progression-Plan aus dem Praxistest (2026-12-07)", () => {
  const html = readFileSync(join(__dirname, "fixtures", "alpha-progression-plan.html"), "utf8");
  it("ordnet alle 35 Übungen sicher zu, ohne Nacharbeit", () => {
    const draft = buildDraft(parseAlphaProgressionHtml(html));
    const all = draft.days.flatMap((d) => d.exercises);
    expect(all).toHaveLength(35);
    const notSure = all.filter((e) => !(e.exerciseId && e.match.confidence === "high")).map((e) => e.sourceName);
    expect(notSure).toEqual([]);
  });
  it.each([
    ["Schulterdrücken im Sitzen · Multipresse", "smith_machine_overhead_shoulder_press"],
    ["Trizeps Kickbacks · Kabelzug", "cable_triceps_kickback"],
    ["Trizepsdrücken untergriff · Kabelzug", "reverse_grip_triceps_pushdown"],
    ["Latzug weit mit Obergriff · Kabelzug", "lat_pulldown"],
    ["Latzug eng mit Neutralgriff · Kabelzug", "neutral_grip_lat_pulldown"],
    ["Spider Curls · Kurzhanteln", "dumbbell_spider_curl"],
    ["Schräge Brustpresse · Maschine", "machine_incline_chest_press"],
  ])("%s → %s", (name, id) => {
    expect(matchExercise(name)).toMatchObject({ status: "matched", exerciseId: id, confidence: "high" });
  });
  it("Griffangabe entscheidet zwischen sonst gleich guten Kandidaten", () => {
    expect(matchExercise("Latzug mit Untergriff (Kabel)").candidates[0]?.exerciseId).not.toBe("neutral_grip_lat_pulldown");
  });
});

describe("Import-Aliasse", () => {
  it("zeigen nur auf vorhandene Übungen", async () => {
    const { importAliasTargets } = await import("../matching");
    const { getExercise } = await import("../../exercises/catalog");
    expect(importAliasTargets().filter((id) => !getExercise(id))).toEqual([]);
  });
});
