import { describe, expect, it } from "vitest";
import { muscleLevels, muscleLoad, rankedMuscles } from "../muscle-map";
import type { Muscle } from "../../muscles";

const catalog: Record<string, { primary: Muscle[]; secondary: Muscle[] }> = {
  bench: { primary: ["chest"], secondary: ["triceps", "front_delts"] },
  dips: { primary: ["triceps", "chest"], secondary: ["front_delts"] },
  raise: { primary: ["side_delts"], secondary: [] },
};
const lookup = (id: string) => catalog[id];

describe("Muskelübersicht eines Trainingstags", () => {
  it("zählt Hauptmuskeln voll und Hilfsmuskeln getrennt", () => {
    const load = muscleLoad(
      [
        { exerciseId: "bench", sets: 3 },
        { exerciseId: "dips", sets: 2 },
        { exerciseId: "unknown", sets: 4 },
      ],
      lookup,
    );
    expect(load.get("chest")).toEqual({ direct: 5, indirect: 0 });
    expect(load.get("triceps")).toEqual({ direct: 2, indirect: 3 });
    expect(load.get("front_delts")).toEqual({ direct: 0, indirect: 5 });
    expect(load.has("side_delts")).toBe(false);
    const levels = muscleLevels(load);
    expect(levels.get("triceps")).toBe("primary");
    expect(levels.get("front_delts")).toBe("secondary");
    expect(rankedMuscles(load).map((m) => m.muscle)).toEqual(["chest", "triceps", "front_delts"]);
  });

  it("ohne Übungen gibt es keine beanspruchten Muskeln", () => {
    expect(muscleLoad([], lookup).size).toBe(0);
  });
});
