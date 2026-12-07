import { describe, expect, it } from "vitest";
import { recommendationHeadline } from "../display";

describe("recommendationHeadline", () => {
  it("Steigerung", () => {
    expect(recommendationHeadline({ kind: "increase_weight", targets: [{ weightKg: 82.5, reps: 8 }, { weightKg: 82.5, reps: 8 }] })).toEqual({
      arrow: "up",
      text: "82,5 kg × 8",
      label: "Gewicht steigern",
    });
  });
  it("Wiederholungen je Satz", () => {
    expect(recommendationHeadline({ kind: "increase_reps", targets: [{ weightKg: 80, reps: 10 }, { weightKg: 80, reps: 10 }, { weightKg: 80, reps: 9 }] })?.text).toBe("80 kg · 10/10/9 Wdh.");
  });
  it("keine Zeile ohne Zielwerte oder bei Halteübungen", () => {
    expect(recommendationHeadline({ kind: "first_session", targets: [{ weightKg: null, reps: 12 }] })).toBeNull();
    expect(recommendationHeadline({ kind: "hold", targets: [{ weightKg: null, reps: 30 }] }, "time")).toBeNull();
    expect(recommendationHeadline(null)).toBeNull();
  });
  it("Unterstützung", () => {
    expect(recommendationHeadline({ kind: "increase_weight", targets: [{ weightKg: 20, reps: 6 }] }, "assisted")?.label).toBe("Weniger Unterstützung");
  });
});
