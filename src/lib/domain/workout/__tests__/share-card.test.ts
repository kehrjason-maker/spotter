import { describe, expect, it } from "vitest";
import { buildShareCard, formatDuration, shareCardText, SHARE_CARD_MAX_EXERCISES, type ShareCardInput } from "../share-card";
import { sessionFigures, type SummaryExercise } from "../summary";
import { loadModeOf } from "../../exercises/catalog";

const done = "2026-12-08T17:30:00Z";
const set = (weightKg: number | null, reps: number | null, extra: Partial<{ type: string; durationSeconds: number | null; completedAt: string | null }> = {}) => ({
  type: "working",
  weightKg,
  reps,
  rir: null,
  completedAt: done,
  ...extra,
});

const input = (exercises: SummaryExercise[], over: Partial<ShareCardInput> = {}): ShareCardInput => ({
  name: "Push A",
  startedAt: "2026-12-08T23:30:00Z",
  minutes: 58,
  figures: sessionFigures(exercises),
  records: 0,
  timeZone: "Europe/Berlin",
  describe: (id) => ({ name: id, mode: loadModeOf(id) }),
  ...over,
});

describe("buildShareCard", () => {
  it("zeigt dieselben Zahlen wie die Auswertung", () => {
    const ex: SummaryExercise[] = [
      { exerciseId: "barbell_bench_press", sets: [set(40, 10, { type: "warmup" }), set(80, 8), set(82.5, 6)] },
      { exerciseId: "pull_up", sets: [set(null, 10)] },
      { exerciseId: "barbell_squat", sets: [set(100, 5, { completedAt: null })] },
    ];
    const card = buildShareCard(input(ex));
    expect(card.hero).toEqual({ value: "1.135", unit: "kg", label: "bewegtes Gewicht" });
    expect(card.stats).toEqual([
      { label: "Dauer", value: "58 min" },
      { label: "Sätze", value: "3" },
      { label: "Übungen", value: "2" },
    ]);
    // Übung ohne erledigte Arbeitssätze erscheint nicht.
    expect(card.exercises).toEqual([
      { name: "barbell_bench_press", detail: "2 Sätze · 82,5 kg × 6" },
      { name: "pull_up", detail: "1 Satz · 10 Wdh." },
    ]);
  });

  it("lässt eine unbekannte Dauer weg statt 0 zu zeigen", () => {
    const card = buildShareCard(input([{ exerciseId: "barbell_bench_press", sets: [set(80, 8)] }], { minutes: null }));
    expect(card.stats.map((s) => s.label)).toEqual(["Satz", "Übung"]);
  });

  it("nur Körpergewicht: Wiederholungen statt 0 kg", () => {
    const card = buildShareCard(input([{ exerciseId: "pull_up", sets: [set(null, 10), set(null, 8)] }]));
    expect(card.hero).toEqual({ value: "18", unit: "Wdh.", label: "Wiederholungen gesamt" });
  });

  it("Halteübungen: gehaltene Zeit", () => {
    const card = buildShareCard(input([{ exerciseId: "plank", sets: [set(null, null, { durationSeconds: 60 }), set(null, null, { durationSeconds: 45 })] }]));
    expect(card.hero).toEqual({ value: "105", unit: "s", label: "gehalten" });
    expect(card.exercises[0].detail).toBe("2 Sätze · 105 s gesamt");
  });

  it("ohne erledigte Sätze keine Hauptzahl", () => {
    const card = buildShareCard(input([{ exerciseId: "pull_up", sets: [set(null, 10, { completedAt: null })] }]));
    expect(card.hero).toBeNull();
    expect(card.exercises).toEqual([]);
  });

  it("kürzt lange Übungslisten und zählt den Rest", () => {
    const ids = ["barbell_bench_press", "barbell_squat", "pull_up", "deadlift", "overhead_press", "barbell_row", "plank", "dip"];
    const card = buildShareCard(input(ids.map((id) => ({ exerciseId: id, sets: [set(20, 10)] }))));
    expect(card.exercises).toHaveLength(SHARE_CARD_MAX_EXERCISES);
    expect(card.moreExercises).toBe(ids.length - SHARE_CARD_MAX_EXERCISES);
  });

  it("Datum und Dateiname in der Zeitzone des Nutzers", () => {
    const card = buildShareCard(input([{ exerciseId: "barbell_bench_press", sets: [set(80, 8)] }]));
    expect(card.dateLabel).toBe("Mittwoch, 9. Dezember 2026");
    expect(card.fileName).toBe("spotter-training-2026-12-09.png");
  });
});

describe("formatDuration", () => {
  it("formatiert Minuten und Stunden", () => {
    expect(formatDuration(0)).toBe("< 1 min");
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(60)).toBe("1 h");
    expect(formatDuration(72)).toBe("1 h 12 min");
  });
});

describe("shareCardText", () => {
  it("ein Satz mit Kernzahlen und Link zur App", () => {
    const card = buildShareCard(input([{ exerciseId: "barbell_bench_press", sets: [set(80, 8), set(80, 8)] }]));
    expect(shareCardText(card, "https://spotter.example")).toBe("Push A erledigt: 1.280 kg bewegtes Gewicht, 2 Sätze, 1 Übung. Getrackt mit Spotter: https://spotter.example");
  });
});
