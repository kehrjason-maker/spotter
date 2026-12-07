import { describe, expect, it } from "vitest";
import { niceTicks } from "@/lib/chart";

describe("niceTicks", () => {
  it("liefert runde Schritte innerhalb des Bereichs", () => {
    expect(niceTicks(76.6, 83.4)).toEqual([78, 80, 82]);
    expect(niceTicks(0, 100)).toEqual([0, 25, 50, 75, 100]);
  });
  it("kleine Bereiche ohne Gleitkomma-Reste", () => {
    expect(niceTicks(80.1, 80.9)).toEqual([80.25, 80.5, 80.75]);
  });
  it("Sonderfälle", () => {
    expect(niceTicks(5, 5)).toEqual([5]);
    expect(niceTicks(Number.NaN, 3)).toEqual([]);
  });
});
