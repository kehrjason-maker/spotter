import { describe, expect, it } from "vitest";
import { searchExercises } from "../search";

describe("Übungssuche", () => {
  it("Kraftübungen vor Dehnübungen: „Bizeps“ findet Curls, keine Dehnung unter den ersten fünf", () => {
    const top = searchExercises("bizeps", { limit: 5 });
    expect(top.length).toBe(5);
    expect(top.every((e) => e.category !== "mobility")).toBe(true);
  });

  it("Dehnübungen bleiben direkt auffindbar", () => {
    expect(searchExercises("Bizepsdehnung", { limit: 3 }).some((e) => e.category === "mobility")).toBe(true);
  });

  it("Tippfehler und Umlaute: „bankdrucken“ findet Bankdrücken (Langhantel) zuerst", () => {
    expect(searchExercises("bankdrucken")[0].nameDe).toBe("Bankdrücken (Langhantel)");
  });
});
