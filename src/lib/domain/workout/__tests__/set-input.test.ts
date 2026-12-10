import { describe, expect, it } from "vitest";
import { checkSetInput, invalidSetFields, setValueError } from "../set-input";

describe("Satzeingaben prüfen", () => {
  it("akzeptiert gültige Werte mit Komma oder Punkt", () => {
    expect(checkSetInput("weightKg", "40,5")).toEqual({ ok: true, value: 40.5 });
    expect(checkSetInput("weightKg", "42.25")).toEqual({ ok: true, value: 42.25 });
    expect(checkSetInput("weightKg", "0")).toEqual({ ok: true, value: 0 });
    expect(checkSetInput("reps", "12")).toEqual({ ok: true, value: 12 });
    expect(checkSetInput("rir", "2,5")).toEqual({ ok: true, value: 2.5 });
    expect(checkSetInput("rpe", "8")).toEqual({ ok: true, value: 8 });
    expect(checkSetInput("durationSeconds", "45")).toEqual({ ok: true, value: 45 });
  });

  it("leere Eingabe bedeutet keine Angabe", () => {
    expect(checkSetInput("rir", "  ")).toEqual({ ok: true, value: null });
  });

  it("Zwischenstände beim Tippen sind gültig (40, → 40)", () => {
    expect(checkSetInput("weightKg", "40,")).toEqual({ ok: true, value: 40 });
  });

  it("negatives Gewicht wird gemeldet, nicht verworfen", () => {
    const r = checkSetInput("weightKg", "-40");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/negativ/);
    expect(checkSetInput("weightKg", "−40").ok).toBe(false);
  });

  it("RIR über 10 wird gemeldet statt auf 10 begrenzt", () => {
    const r = checkSetInput("rir", "99");
    expect(r).toEqual({ ok: false, error: "RIR: erlaubt sind 0 bis 10." });
  });

  it("halbe Wiederholungen werden gemeldet statt aufgerundet", () => {
    expect(checkSetInput("reps", "1,5")).toEqual({ ok: false, error: "Wiederholungen: nur ganze Zahlen." });
  });

  it("RIR nur in ganzen oder halben Schritten", () => {
    expect(checkSetInput("rir", "1,3").ok).toBe(false);
  });

  it("Gewicht höchstens zwei Nachkommastellen und höchstens 1000 kg", () => {
    expect(checkSetInput("weightKg", "82,456").ok).toBe(false);
    expect(checkSetInput("weightKg", "1000,5").ok).toBe(false);
    expect(checkSetInput("weightKg", "1000").ok).toBe(true);
  });

  it("keine Zahl wird gemeldet", () => {
    expect(checkSetInput("reps", "abc").ok).toBe(false);
    expect(checkSetInput("reps", "-").ok).toBe(false);
    expect(checkSetInput("reps", "1e3").ok).toBe(false);
  });

  it("prüft gespeicherte Werte", () => {
    expect(setValueError("rir", 10)).toBeNull();
    expect(setValueError("rir", Number.NaN)).not.toBeNull();
    expect(invalidSetFields({ weightKg: -1, reps: 1.5, rir: 99, durationSeconds: null })).toEqual(["weightKg", "reps", "rir"]);
    expect(invalidSetFields({ weightKg: 40.5, reps: 8, rir: 2 })).toEqual([]);
  });
});
