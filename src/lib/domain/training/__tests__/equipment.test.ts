import { describe, expect, it } from "vitest";
import { GYM_EQUIPMENT } from "../../exercises/types";
import { availableEquipment, displayedPlanIssues, missingEquipment, missingEquipmentMessage } from "../equipment";
import { buildManualPlan, defaultPrescription, type ManualContext } from "../manual";

const ex = (exerciseId: string) => ({ exerciseId, ...defaultPrescription(exerciseId) });
// Die Übungen aus dem Betatest vom 10.12.2026 (Alpha-Progression-Import, Fitnessstudio gewählt)
const BETA = ["hip_thrust_machine", "bulgarian_split_squat", "leg_extension", "seated_leg_curl", "back_extension", "lat_pulldown"];

describe("Verfügbare Ausstattung", () => {
  it("Fitnessstudio: gespeicherte leere Liste heißt übliche Studioausstattung, nicht „nichts vorhanden“", () => {
    expect(availableEquipment("gym", [])).toEqual({ equipment: [...GYM_EQUIPMENT], assumed: true });
    expect(availableEquipment("gym", null).assumed).toBe(true);
  });

  it("Homegym: genau die angegebenen Geräte, Unbekanntes wird ignoriert", () => {
    expect(availableEquipment("home", ["dumbbell", "bench", "laser"])).toEqual({ equipment: ["dumbbell", "bench"], assumed: false });
    expect(availableEquipment(null, null)).toEqual({ equipment: [], assumed: false });
  });

  it("Körpergewicht fehlt nie; Meldung nennt das fehlende Gerät", () => {
    expect(missingEquipment(["bodyweight", "cable"], [])).toEqual(["cable"]);
    expect(missingEquipmentMessage("Latziehen", ["cable"])).toBe("Latziehen benötigt Kabelzug (laut deinen Angaben zur Ausstattung nicht vorhanden).");
    expect(missingEquipmentMessage("X", ["machine", "bench"])).toContain("benötigt Maschinen und Hantelbank");
  });
});

describe("Betatest 10.12.2026: Import im Fitnessstudio", () => {
  const gym: ManualContext = { ...availableEquipment("gym", []), equipmentAssumed: true, sessionMinutes: 90, limitations: [], excludedExerciseIds: [], priorities: [] };

  it("keine Equipment-Warnung für Studiogeräte", () => {
    const r = buildManualPlan([{ name: "Beine", weekday: null, exercises: BETA.map(ex) }], gym);
    expect(r.issues.filter((i) => i.code === "missing_equipment")).toEqual([]);
  });

  it("Homegym ohne Maschinen: echte Warnung mit Gerätenamen, blockiert nicht", () => {
    const home: ManualContext = { ...gym, ...availableEquipment("home", ["dumbbell", "bench"]), equipmentAssumed: false };
    const r = buildManualPlan([{ name: "Beine", weekday: null, exercises: BETA.map(ex) }], home);
    const eq = r.issues.filter((i) => i.code === "missing_equipment");
    expect(eq.map((i) => i.message)).toContain("Beinstrecker benötigt Maschinen (laut deinen Angaben zur Ausstattung nicht vorhanden).");
    expect(eq.some((i) => i.message.startsWith("Bulgarische"))).toBe(false);
    expect(eq.every((i) => i.severity === "warning")).toBe(true);
  });

  it("gesundheitliche Einschränkung bleibt sichtbar und erscheint je Übung nur einmal", () => {
    const knee: ManualContext = { ...gym, limitations: ["knee"] };
    const r = buildManualPlan(
      [
        { name: "A", weekday: null, exercises: BETA.map(ex) },
        { name: "B", weekday: null, exercises: BETA.map(ex) },
      ],
      knee,
    );
    const conflicts = r.issues.filter((i) => i.code === "limitation_conflict").map((i) => i.message);
    expect(conflicts).toContain("Beinstrecker belastet Knie, wofür eine Einschränkung angegeben ist.");
    expect(new Set(conflicts).size).toBe(conflicts.length);
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
  });
});

describe("Gespeicherte Hinweise älterer Pläne", () => {
  it("blendet falsche Equipment-Hinweise im Studio aus, Gesundheitshinweise bleiben", () => {
    const stored = [
      { code: "missing_equipment", message: "Beinstrecker benötigt nicht verfügbares Equipment." },
      { code: "limitation_conflict", message: "Beinstrecker belastet Knie, wofür eine Einschränkung angegeben ist." },
    ];
    expect(displayedPlanIssues(stored, true).map((i) => i.code)).toEqual(["limitation_conflict"]);
    expect(displayedPlanIssues(stored, false)).toHaveLength(2);
  });
});
