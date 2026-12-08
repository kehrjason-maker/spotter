import { describe, expect, it } from "vitest";
import { appendTranscript, MEAL_TEXT_MAX, normalizeMealText } from "../text";

describe("normalizeMealText", () => {
  it("fasst Leerraum zusammen und entfernt Steuerzeichen", () => {
    expect(normalizeMealText("  200 g Reis\n\tmit   Hähnchen \u0007 ")).toBe("200 g Reis mit Hähnchen");
  });
  it("lehnt leere, zu kurze oder buchstabenlose Eingaben ab", () => {
    expect(normalizeMealText("")).toBeNull();
    expect(normalizeMealText("  Ei")).toBeNull();
    expect(normalizeMealText("123 456")).toBeNull();
    expect(normalizeMealText("...!!!")).toBeNull();
  });
  it("akzeptiert kurze echte Beschreibungen", () => {
    expect(normalizeMealText("Apfel")).toBe("Apfel");
    expect(normalizeMealText("2 Eier")).toBe("2 Eier");
  });
  it("kürzt auf die Höchstlänge", () => {
    const long = "Reis ".repeat(200);
    const out = normalizeMealText(long)!;
    expect(out.length).toBeLessThanOrEqual(MEAL_TEXT_MAX);
    expect(out.endsWith(" ")).toBe(false);
  });
});

describe("appendTranscript", () => {
  it("übernimmt das erste Diktat direkt", () => {
    expect(appendTranscript("", "  zwei Brötchen mit Butter ")).toBe("zwei Brötchen mit Butter");
  });
  it("trennt weitere Diktate mit Komma", () => {
    expect(appendTranscript("zwei Brötchen", "ein Kaffee mit Milch")).toBe("zwei Brötchen, ein Kaffee mit Milch");
  });
  it("setzt kein zweites Satzzeichen", () => {
    expect(appendTranscript("zwei Brötchen.", "ein Kaffee")).toBe("zwei Brötchen. ein Kaffee");
  });
  it("ignoriert leere Diktate", () => {
    expect(appendTranscript("Apfel", "   ")).toBe("Apfel");
  });
  it("hält die Höchstlänge ein", () => {
    expect(appendTranscript("a".repeat(MEAL_TEXT_MAX), "Banane").length).toBe(MEAL_TEXT_MAX);
  });
});
