import { describe, expect, it } from "vitest";
import { ALL_EXERCISES, getExercise } from "../catalog";
import { SUPERSEDED_BY, canonicalExerciseId, exerciseFamily } from "../duplicates";
import { searchExercises } from "../search";
import { rankAlternatives } from "../alternatives";
import { matchExercise } from "../../import/matching";

describe("zusammengeführte Dubletten", () => {
  it("lassen alte IDs auflösbar (Verlauf, Pläne, Importe) und zeigen auf eine sichtbare Hauptübung", () => {
    for (const [dup, canonical] of Object.entries(SUPERSEDED_BY)) {
      expect(getExercise(dup)?.supersededBy, dup).toBe(canonical);
      expect(getExercise(canonical), canonical).toBeDefined();
      expect(SUPERSEDED_BY[canonical], `${canonical} darf selbst keine Dublette sein`).toBeUndefined();
      expect(ALL_EXERCISES.some((e) => e.id === dup), dup).toBe(false);
      expect(ALL_EXERCISES.some((e) => e.id === canonical), canonical).toBe(true);
    }
  });

  it("fassen den Verlauf beider IDs zusammen", () => {
    expect(canonicalExerciseId("hip_abduction_machine")).toBe("cable_hip_abduction");
    expect(exerciseFamily("cable_hip_abduction").sort()).toEqual(["cable_hip_abduction", "hip_abduction_machine"]);
    expect(exerciseFamily("hip_abduction_machine").sort()).toEqual(["cable_hip_abduction", "hip_abduction_machine"]);
    expect(exerciseFamily("barbell_bench_press")).toEqual(["barbell_bench_press"]);
  });

  it("findet über alte Namen die Hauptübung, nicht die Dublette", () => {
    expect(searchExercises("Abduktorenmaschine")[0].id).toBe("cable_hip_abduction");
    expect(searchExercises("Abduktion (Maschine)")[0].id).toBe("cable_hip_abduction");
    const dips = searchExercises("Barrendips").map((e) => e.id);
    expect(dips[0]).toBe("dip");
    expect(dips).not.toContain("parallel_bar_dip");
    expect(searchExercises("Latzug mit V-Griff")[0].id).toBe("neutral_grip_lat_pulldown");
    const lateral = searchExercises("Seitheben sitzend").map((e) => e.id);
    expect(lateral.filter((id) => id === "seated_dumbbell_lateral_raise" || id === "seated_side_lateral_raise")).toEqual(["seated_dumbbell_lateral_raise"]);
  });

  it("schlägt die Hauptübung nicht als Alternative zur eigenen Dublette vor", () => {
    expect(rankAlternatives("hip_abduction_machine", null).map((a) => a.exercise.id)).not.toContain("cable_hip_abduction");
  });

  it("Import ordnet bekannte Bezeichnungen der Hauptübung zu", () => {
    expect(matchExercise("Abduktoren", "Maschine").exerciseId).toBe("cable_hip_abduction");
    expect(matchExercise("Barrendips").exerciseId).toBe("dip");
  });

  it("verwechselt verwandte, aber andere Übungen nicht über Synonyme", () => {
    expect(searchExercises("Chin-up")[0].id).toBe("chin_up");
    expect(searchExercises("Sit-up")[0].id).toBe("sit_up");
  });

  it("enthält die ergänzten Ruder- und Drückvarianten", () => {
    for (const id of ["seal_row", "pendlay_row", "meadows_row", "landmine_press", "t_bar_row_machine"]) expect(ALL_EXERCISES.some((e) => e.id === id), id).toBe(true);
    expect(searchExercises("Seal Row")[0].id).toBe("seal_row");
    expect(searchExercises("Landmine Press")[0].id).toBe("landmine_press");
  });
});
