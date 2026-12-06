import { describe, expect, it } from "vitest";
import { groupLabels, toggleGroup } from "../supersets";

let n = 0;
const id = () => `n${++n}`;

describe("Supersätze im Plan", () => {
  it("verbinden, beitreten, lösen und beschriften", () => {
    let list: { x: number; supersetGroup: string | null }[] = [{ x: 1, supersetGroup: null }, { x: 2, supersetGroup: null }, { x: 3, supersetGroup: null }];
    list = toggleGroup(list, 1, id);
    expect(groupLabels(list)).toEqual([null, "A1", "A2"]);
    list = toggleGroup(list, 0, id); // erste tritt dem folgenden Supersatz bei
    expect(groupLabels(list)).toEqual(["A1", "A2", "A3"]);
    list = toggleGroup(list, 0, id); // erste löst sich, Rest bleibt Gruppe
    expect(groupLabels(list)).toEqual([null, "A1", "A2"]);
    expect(toggleGroup(list, 2, id).map((e) => e.supersetGroup)).toEqual([null, null, null]);
  });
});
