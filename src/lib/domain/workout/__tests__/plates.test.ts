import { describe, expect, it } from "vitest";
import { DEFAULT_PLATES_KG, barTypeOf, plateBreakdown } from "../plates";

describe("plateBreakdown", () => {
  it("lädt 100 kg auf 20 kg Stange mit 25 + 15 pro Seite", () => {
    const r = plateBreakdown(100, 20, DEFAULT_PLATES_KG);
    expect(r.status).toBe("exact");
    expect(r.perSide).toEqual([25, 15]);
    expect(r.loadedKg).toBe(100);
  });

  it("nutzt die wenigsten Scheiben und bei Gleichstand die größeren", () => {
    expect(plateBreakdown(60, 20, DEFAULT_PLATES_KG).perSide).toEqual([20]);
    expect(plateBreakdown(82.5, 20, DEFAULT_PLATES_KG).perSide).toEqual([25, 5, 1.25]);
    // ohne 15er: 30 pro Seite = 25 + 5
    expect(plateBreakdown(80, 20, [25, 20, 10, 5, 2.5, 1.25]).perSide).toEqual([25, 5]);
  });

  it("rechnet ohne Rundungsfehler mit kleinen Scheiben", () => {
    const r = plateBreakdown(22.5, 20, DEFAULT_PLATES_KG);
    expect(r).toMatchObject({ status: "exact", perSide: [1.25], loadedKg: 22.5 });
    expect(plateBreakdown(21, 20, [0.5]).perSide).toEqual([0.5]);
  });

  it("nennt die nächsten machbaren Gewichte, wenn das Ziel nicht genau geht", () => {
    const r = plateBreakdown(61, 20, DEFAULT_PLATES_KG);
    expect(r.status).toBe("approx");
    expect(r.lowerKg).toBe(60);
    expect(r.upperKg).toBe(62.5);
    expect(r.perSide).toEqual([20]);
    // nur große Scheiben: 30 kg auf 20er Stange geht nicht, nächstes darüber 40
    const big = plateBreakdown(30, 20, [10]);
    expect(big).toMatchObject({ status: "approx", lowerKg: 20, upperKg: 40, perSide: [] });
  });

  it("Sonderfälle: leichter als die Stange, nur Stange, keine Scheiben", () => {
    expect(plateBreakdown(15, 20, DEFAULT_PLATES_KG)).toMatchObject({ status: "below_bar", upperKg: 20 });
    expect(plateBreakdown(20, 20, DEFAULT_PLATES_KG)).toMatchObject({ status: "bar_only", perSide: [] });
    expect(plateBreakdown(50, 20, [])).toMatchObject({ status: "no_plates" });
  });

  it("SZ-Stange mit 10 kg", () => {
    expect(plateBreakdown(30, 10, DEFAULT_PLATES_KG).perSide).toEqual([10]);
  });
});

describe("barTypeOf", () => {
  it("erkennt Langhantel und SZ-Stange, nicht aber Körpergewichtsübungen oder Zeitübungen", () => {
    expect(barTypeOf({ equipment: ["barbell", "rack"], nameDe: "Kniebeugen (Langhantel)" }, "load")).toBe("barbell");
    expect(barTypeOf({ equipment: ["ez_bar"], nameDe: "SZ-Curls" }, "load")).toBe("ez_bar");
    expect(barTypeOf({ equipment: ["rack", "barbell"], nameDe: "Rudern im Hang (Körpergewicht)" }, "load")).toBeNull();
    expect(barTypeOf({ equipment: ["barbell"], nameDe: "Handkraft" }, "time")).toBeNull();
    expect(barTypeOf({ equipment: ["dumbbell"], nameDe: "Kurzhantelrudern" }, "load")).toBeNull();
  });
});
