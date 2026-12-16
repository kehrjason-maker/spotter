import { describe, expect, it } from "vitest";
import { workoutsCsv } from "../csv";

describe("workoutsCsv", () => {
  it("eine Zeile je Satz, Semikolon, Dezimalkomma, leere Felder statt 0, BOM", () => {
    const csv = workoutsCsv([
      { date: "2026-12-16", time: "18:05", workout: "Push; schwer", status: "completed", deload: false, exercise: "Bankdrücken (Langhantel)", setNo: 1, setType: "working", weightKg: 82.5, reps: 8, durationSeconds: null, rir: 1.5 },
      { date: "2026-12-16", time: "18:05", workout: "Push; schwer", status: "completed", deload: true, exercise: "Plank", setNo: 1, setType: "warmup", weightKg: null, reps: null, durationSeconds: 45, rir: null },
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines[0]).toBe("Datum;Uhrzeit;Training;Status;Entlastungswoche;Übung;Satz;Satztyp;Gewicht (kg);Wiederholungen;Dauer (s);RIR");
    expect(lines[1]).toBe('2026-12-16;18:05;"Push; schwer";Vollständig;nein;Bankdrücken (Langhantel);1;Arbeitssatz;82,5;8;;1,5');
    expect(lines[2]).toBe('2026-12-16;18:05;"Push; schwer";Vollständig;ja;Plank;1;Aufwärmsatz;;;45;');
  });

  it("verhindert Formeln in Namen", () => {
    const csv = workoutsCsv([{ date: "2026-12-16", time: "18:05", workout: "=HYPERLINK(1)", status: null, deload: false, exercise: "+x", setNo: 1, setType: "working", weightKg: 10, reps: 5, durationSeconds: null, rir: null }]);
    expect(csv).toContain(";'=HYPERLINK(1);");
    expect(csv).toContain(";'+x;");
  });
});
