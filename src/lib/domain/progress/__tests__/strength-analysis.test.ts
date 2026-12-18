import { describe, expect, it } from "vitest";
import {
  chartPoints,
  changeTone,
  filterGroupsOf,
  formatDelta,
  formatMetric,
  formatPct,
  formatSet,
  metricsFor,
  overviewRow,
  pickerList,
  primaryMetric,
  rangeStart,
  sessionPoints,
  strengthStats,
  strengthTrend,
  type StrengthSession,
} from "../strength-analysis";

let n = 0;
const s = (date: string, sets: [number, number, (number | null)?, string?][], extra: Partial<StrengthSession> = {}): StrengthSession => ({
  id: `s${++n}`,
  date,
  aborted: false,
  deload: false,
  sets: sets.map(([weightKg, reps, rir = null, type = "working"]) => ({ weightKg, reps, rir, type })),
  ...extra,
});

const TODAY = "2026-12-18";

describe("sessionPoints", () => {
  it("berechnet 1RM, Gewicht, Wiederholungen und Volumen nur aus Arbeitssätzen", () => {
    const [p] = sessionPoints([s("2026-12-01", [[40, 10, null, "warmup"], [80, 8], [80, 7], [60, 15, null, "drop"]])], "load");
    expect(p.e1rm).toBe(101.3); // 80 × (1 + 8/30)
    expect(p.weight).toBe(80);
    expect(p.reps).toBe(8);
    expect(p.volume).toBe(80 * 8 + 80 * 7);
    expect(p.best).toMatchObject({ weightKg: 80, reps: 8, e1rm: 101.3 });
  });

  it("berücksichtigt RIR im geschätzten 1RM", () => {
    const [a] = sessionPoints([s("2026-12-01", [[100, 5, 0]])], "load");
    const [b] = sessionPoints([s("2026-12-01", [[100, 5, 2]])], "load");
    expect(b.e1rm!).toBeGreaterThan(a.e1rm!);
  });

  it("über 15 Wiederholungen kein 1RM, bester Satz dann nach Gewicht", () => {
    const [p] = sessionPoints([s("2026-12-01", [[20, 20], [25, 16]])], "load");
    expect(p.e1rm).toBeNull();
    expect(p.best).toMatchObject({ weightKg: 25, reps: 16 });
  });

  it("markiert Bestleistungen erst ab der zweiten Einheit und nur echte Steigerungen", () => {
    const pts = sessionPoints([s("2026-11-01", [[80, 8]]), s("2026-11-08", [[80, 8]]), s("2026-11-15", [[85, 6]]), s("2026-11-22", [[82.5, 9]])], "load");
    expect(pts.map((p) => p.prs)).toEqual([[], [], ["e1rm", "weight"], ["e1rm"]]);
  });

  it("Körpergewicht: Wiederholungsrekord, Volumen = Wiederholungen gesamt", () => {
    const pts = sessionPoints([s("2026-11-01", [[0, 8], [0, 7]]), s("2026-11-08", [[0, 10], [0, 8]])], "bodyweight");
    expect(pts[1].prs).toEqual(["reps"]);
    expect(pts[1].volume).toBe(18);
    expect(pts[1].e1rm).toBeNull();
    expect(pts[1].weight).toBeNull();
  });

  it("Entlastungswochen setzen keine Bestleistung", () => {
    const pts = sessionPoints([s("2026-11-01", [[80, 5]]), s("2026-11-08", [[90, 5]], { deload: true })], "load");
    expect(pts[1].prs).toEqual([]);
  });

  it("Einheiten ohne gültige Sätze fallen weg", () => {
    expect(sessionPoints([s("2026-11-01", [[40, 10, null, "warmup"]])], "load")).toEqual([]);
  });
});

describe("Kennzahlen", () => {
  it("bietet 1RM nur an, wenn es schätzbar ist", () => {
    expect(metricsFor("load", sessionPoints([s("2026-12-01", [[80, 8]])], "load"))).toEqual(["e1rm", "weight", "reps", "volume"]);
    expect(metricsFor("load", sessionPoints([s("2026-12-01", [[20, 20]])], "load"))).toEqual(["weight", "reps", "volume"]);
    expect(primaryMetric("bodyweight", [])).toBe("reps");
  });

  it("Zeitraumgrenzen", () => {
    expect(rangeStart("1m", TODAY)).toBe("2026-11-19");
    expect(rangeStart("all", TODAY)).toBeNull();
  });
});

describe("strengthStats", () => {
  const history = [
    s("2026-07-01", [[70, 8]]),
    s("2026-08-01", [[72.5, 8]]),
    s("2026-10-01", [[75, 8]]),
    s("2026-10-20", [[77.5, 8]]),
    s("2026-11-10", [[80, 8]]),
    s("2026-11-25", [[60, 8]], { aborted: true }),
    s("2026-12-01", [[82.5, 8]]),
    s("2026-12-10", [[65, 8]], { deload: true }),
  ];
  const pts = sessionPoints(history, "load");

  it("aktueller Wert, Rekord und Veränderung im Zeitraum (ohne abgebrochene und Entlastung)", () => {
    const st = strengthStats(pts, "weight", "3m", TODAY);
    expect(st.current).toEqual({ value: 82.5, date: "2026-12-01" });
    expect(st.record).toEqual({ value: 82.5, date: "2026-12-01" });
    expect(st.sessions).toBe(4);
    expect(st.change).toEqual({ abs: 7.5, pct: 10, from: "2026-10-01", to: "2026-12-01", sessions: 4 });
  });

  it("keine Veränderung bei zu wenigen Einheiten", () => {
    const st = strengthStats(pts, "weight", "1m", TODAY);
    expect(st.sessions).toBe(1);
    expect(st.change).toBeNull();
  });

  it("Vergleich mit dem Vorzeitraum braucht in beiden Zeiträumen genug Einheiten", () => {
    expect(strengthStats(pts, "weight", "1m", TODAY).previous).toBeNull(); // davor nur eine Einheit
    const st = strengthStats(pts, "weight", "3m", TODAY);
    // Vorzeitraum (20.06.–18.09.): 70 und 72,5 → Bestwert 72,5; jetzt 82,5
    expect(st.previous).toEqual({ abs: 10, pct: 13.8, current: 82.5, before: 72.5 });
    expect(strengthStats(pts, "weight", "all", TODAY).previous).toBeNull();
  });

  it("Graphpunkte ohne abgebrochene Einheiten, Entlastung bleibt sichtbar", () => {
    const c = chartPoints(pts, "weight", "1m", TODAY);
    expect(c.map((p) => p.date)).toEqual(["2026-12-01", "2026-12-10"]);
  });

  it("ohne Daten: alles null statt 0", () => {
    const st = strengthStats([], "e1rm", "3m", TODAY);
    expect(st).toEqual({ current: null, record: null, change: null, previous: null, sessions: 0 });
  });
});

describe("strengthTrend (Plateau-Erkennung)", () => {
  const week = (i: number) => `2026-${String(9 + Math.floor(i / 4)).padStart(2, "0")}-${String(1 + (i % 4) * 7).padStart(2, "0")}`;

  it("zu wenige Daten unter 3 vergleichbaren Einheiten", () => {
    expect(strengthTrend(sessionPoints([s(week(0), [[80, 8]]), s(week(1), [[82.5, 8]])], "load"), "load").state).toBe("insufficient_data");
  });

  it("Fortschritt bei neuer Bestleistung", () => {
    const pts = sessionPoints([80, 82.5, 85].map((w, i) => s(week(i), [[w, 8]])), "load");
    expect(strengthTrend(pts, "load").state).toBe("progressing");
  });

  it("eine einzelne schwächere Einheit ist Tagesform, kein Rückgang", () => {
    const pts = sessionPoints([80, 82.5, 85, 75].map((w, i) => s(week(i), [[w, 8]])), "load");
    expect(strengthTrend(pts, "load").state).toBe("bad_day");
    expect(changeTone(-6, "bad_day")).toBe("neutral");
  });

  it("zwei schwächere Einheiten in Folge sind ein Rückgang", () => {
    const pts = sessionPoints([80, 82.5, 85, 75, 75].map((w, i) => s(week(i), [[w, 8]])), "load");
    expect(strengthTrend(pts, "load").state).toBe("declining");
    expect(changeTone(-6, "declining")).toBe("down");
  });

  it("Plateau: seit 4 Einheiten keine Bestleistung", () => {
    const pts = sessionPoints([80, 85, 85, 84, 85, 84.5].map((w, i) => s(week(i), [[w, 8]])), "load");
    expect(strengthTrend(pts, "load").state).toBe("stagnation");
  });

  it("RIR zählt: gleiches Gewicht und Wiederholungen mit mehr Reserve ist Fortschritt", () => {
    const pts = sessionPoints([0, 0, 3].map((rir, i) => s(week(i), [[80, 8, rir]])), "load");
    expect(strengthTrend(pts, "load").state).toBe("progressing");
  });

  it("abgebrochene Einheiten und Entlastungswochen zählen nicht", () => {
    const pts = sessionPoints(
      [
        s(week(0), [[80, 8]]),
        s(week(1), [[82.5, 8]]),
        s(week(2), [[85, 8]]),
        s(week(3), [[50, 8]], { deload: true }),
        s(week(4), [[40, 3]], { aborted: true }),
      ],
      "load",
    );
    expect(strengthTrend(pts, "load").state).toBe("progressing");
  });

  it("Körpergewicht: Wiederholungen + RIR", () => {
    const pts = sessionPoints([8, 9, 11].map((r, i) => s(week(i), [[0, r]])), "bodyweight");
    const t = strengthTrend(pts, "bodyweight");
    expect(t.state).toBe("progressing");
    expect(t.explanation).toContain("Wiederholungsleistung");
  });

  it("Unterstützt: nur Einheiten mit gleicher Unterstützung wie zuletzt", () => {
    const pts = sessionPoints([s(week(0), [[30, 12]]), s(week(1), [[30, 12]]), s(week(2), [[20, 8]]), s(week(3), [[20, 9]])], "assisted");
    expect(strengthTrend(pts, "assisted").state).toBe("insufficient_data");
  });
});

describe("changeTone", () => {
  it("±1 % ist gleich, plus ist grün", () => {
    expect(changeTone(0.5, "progressing")).toBe("neutral");
    expect(changeTone(3, "fluctuation")).toBe("up");
    expect(changeTone(null, null)).toBe("neutral");
  });
});

describe("Übersicht und Auswahl", () => {
  it("Übersichtszeile mit aktuellem Wert, Veränderung, Mini-Graph und PR", () => {
    const pts = sessionPoints([s("2026-11-01", [[80, 8]]), s("2026-11-15", [[82.5, 8]]), s("2026-12-01", [[85, 8]])], "load");
    const row = overviewRow({ id: "bench", kind: "load" }, pts, "3m", TODAY)!;
    expect(row.metric).toBe("e1rm");
    expect(row.current).toEqual({ value: 107.7, date: "2026-12-01" });
    expect(row.changePct).toBe(6.3);
    expect(row.tone).toBe("up");
    expect(row.spark).toEqual([101.3, 104.5, 107.7]);
    expect(row.pr).toBe(true);
  });

  it("außerhalb des Zeitraums: letzter bekannter Wert, keine Veränderung", () => {
    const pts = sessionPoints([s("2026-01-01", [[80, 8]])], "load");
    const row = overviewRow({ id: "bench", kind: "load" }, pts, "1m", TODAY)!;
    expect(row.current).toEqual({ value: 101.3, date: "2026-01-01" });
    expect(row.changePct).toBeNull();
    expect(row.spark).toEqual([]);
  });

  it("Muskelgruppen und Suche (ohne Umlaute, Groß/klein egal), angepinnte zuerst", () => {
    expect(filterGroupsOf(["front_delts", "triceps"])).toEqual(["shoulders", "arms"]);
    const items = [
      { name: "Kniebeuge", groups: ["legs" as const], pinned: false, lastDate: "2026-12-10" },
      { name: "Bankdrücken", groups: ["chest" as const], pinned: false, lastDate: "2026-12-12" },
      { name: "Schulterdrücken", groups: ["shoulders" as const], pinned: true, lastDate: "2026-11-01" },
    ];
    expect(pickerList(items, "", null).map((x) => x.name)).toEqual(["Schulterdrücken", "Bankdrücken", "Kniebeuge"]);
    expect(pickerList(items, "drucken", null).map((x) => x.name)).toEqual(["Schulterdrücken", "Bankdrücken"]);
    expect(pickerList(items, "druecken", null).map((x) => x.name)).toEqual(["Schulterdrücken", "Bankdrücken"]);
    expect(pickerList(items, "BANK", null).map((x) => x.name)).toEqual(["Bankdrücken"]);
    expect(pickerList(items, "", "legs").map((x) => x.name)).toEqual(["Kniebeuge"]);
  });
});

describe("Darstellung", () => {
  it("formatiert Werte, Veränderungen und Sätze", () => {
    expect(formatMetric(101.25, "e1rm", "load")).toBe("101,3 kg");
    expect(formatMetric(12340, "volume", "load")).toBe("12.340 kg");
    expect(formatMetric(42, "volume", "bodyweight")).toBe("42 Wdh.");
    expect(formatDelta(-2.5, "weight", "load")).toBe("−2,5 kg");
    expect(formatDelta(0, "reps", "load")).toBe("±0 Wdh.");
    expect(formatPct(6.25)).toBe("+6,3 %");
    expect(formatSet({ weightKg: 82.5, reps: 8 }, "load")).toBe("82,5 kg × 8");
    expect(formatSet({ weightKg: 0, reps: 12 }, "bodyweight")).toBe("12 Wdh.");
    expect(formatSet({ weightKg: 20, reps: 8 }, "assisted")).toBe("−20 kg × 8");
  });
});
