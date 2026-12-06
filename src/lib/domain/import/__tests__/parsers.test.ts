import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseAlphaProgressionHtml, SourceFormatError } from "../alpha-progression";
import { parseCsv, parsePlanCsv } from "../csv";
import { hevyRoutinesToPlan } from "../hevy";
import { parsePlanJson } from "../json";
import { detectLink } from "../links";
import { parsePrescription } from "../prescription";
import { toSpotterPlan } from "../spotter-format";
import { parsePlanText } from "../text";

const apHtml = readFileSync(join(__dirname, "fixtures/alpha-progression-plan.html"), "utf8");

describe("Satzangaben", () => {
  it.each([
    ["3x8-12", { sets: 3, repMin: 8, repMax: 12 }],
    ["3 × 10", { sets: 3, repMin: 10, repMax: 10 }],
    ["4 Sätze · 6–10 Wiederholungen", { sets: 4, repMin: 6, repMax: 10 }],
    ["1 Satz · 10 Wdh", { sets: 1, repMin: 10, repMax: 10 }],
    ["3 sets of 12 reps", { sets: 3, repMin: 12, repMax: 12 }],
    ["3x 12/10/8", { sets: 3, repMin: 8, repMax: 12 }],
  ])("%s", (line, exp) => {
    expect(parsePrescription(line)).toMatchObject(exp);
  });

  it("RIR, RPE, Pause, Gewicht und Name", () => {
    const p = parsePrescription("Kniebeugen 4x5 @ RPE 8, 100 kg, Pause 3 min");
    expect(p).toMatchObject({ sets: 4, repMin: 5, repMax: 5, rpe: 8, weightKg: 100, restSeconds: 180, rest: "Kniebeugen" });
    expect(parsePrescription("Pause: 2 Min. 30 Sek.").restSeconds).toBe(150);
    expect(parsePrescription("Bankdrücken 3x8 RIR 1-2").rir).toBe(1.5);
    expect(parsePrescription("Curls 3x12 bis zum Versagen").failure).toBe(true);
    expect(parsePrescription("Plank 3x45s").durationSeconds).toBe(45);
    expect(parsePrescription("Rudern 3x10 135 lbs").weightKg).toBe(61);
  });

  it("erfindet nichts", () => {
    const p = parsePrescription("Bankdrücken");
    expect(p).toMatchObject({ sets: null, repMin: null, rir: null, rpe: null, restSeconds: null, weightKg: null, rest: "Bankdrücken" });
  });
});

describe("Alpha Progression (echte Seitenstruktur)", () => {
  it("liest Name, Tage, Übungen, Sätze und Wiederholungen wie in der Quelle", () => {
    const plan = parseAlphaProgressionHtml(apHtml);
    expect(plan.name).toBe("Bullen mächtiger Plan");
    expect(plan.days.map((d) => d.name)).toEqual(["PUSH", "PULL", "PUSH B", "PULL B"]);
    expect(plan.days.map((d) => d.exercises.length)).toEqual([8, 10, 7, 10]);
    // Satzsummen wie auf der Seite angegeben (13, 13, 13, 14)
    expect(plan.days.map((d) => d.exercises.reduce((s, e) => s + (e.sets ?? 0), 0))).toEqual([13, 13, 13, 14]);
    expect(plan.days[0].exercises[0]).toMatchObject({ name: "Bankdrücken · Multipresse", sets: 1, repMin: 10, repMax: 10, restSeconds: null, rir: null, notes: null, weightKg: null });
    expect(plan.unavailable).toContain("Pausenzeiten");
  });

  it("meldet Seiten ohne Plan", () => {
    expect(() => parseAlphaProgressionHtml("<html><body>Nicht gefunden</body></html>")).toThrow(SourceFormatError);
  });

  it("behandelt HTML in Namen als Text", () => {
    const html = apHtml.replace("Bankdrücken&nbsp;· Multipresse", "&lt;script&gt;x&lt;/script&gt;Bankdrücken&nbsp;· Multipresse");
    expect(parseAlphaProgressionHtml(html).days[0].exercises[0].name).toBe("<script>x</script>Bankdrücken · Multipresse");
  });
});

describe("Freitext", () => {
  it("mehrere Tage, Supersätze, Notizen, Pausen", () => {
    const plan = parsePlanText(`Mein Oberkörper/Unterkörper Plan

Tag 1 – Oberkörper (Montag)
1. Bankdrücken 4x6-8 RIR 2, Pause 3 min
A1. Rudern Kabel 3x10-12
A2. Seitheben 3x12-15
Notiz: langsam ablassen

Tag 2 – Unterkörper
Kniebeugen 3x5 @ RPE 8
Beinbeuger sitzend 3 x 12
`);
    expect(plan.name).toBe("Mein Oberkörper/Unterkörper Plan");
    expect(plan.days).toHaveLength(2);
    expect(plan.days[0]).toMatchObject({ weekday: 0 });
    expect(plan.days[0].exercises.map((e) => e.name)).toEqual(["Bankdrücken", "Rudern Kabel", "Seitheben"]);
    expect(plan.days[0].exercises[0]).toMatchObject({ sets: 4, repMin: 6, repMax: 8, rir: 2, restSeconds: 180 });
    expect(plan.days[0].exercises[1].supersetKey).toBe("A");
    expect(plan.days[0].exercises[2]).toMatchObject({ supersetKey: "A", notes: "langsam ablassen" });
    expect(plan.days[1].exercises[0]).toMatchObject({ name: "Kniebeugen", rpe: 8, sets: 3 });
  });

  it("kopierte Hevy-Seite (Name, darunter Angaben, Pause)", () => {
    const plan = parsePlanText(`3-Day Push/Pull/Legs Split
Push
Bankdrücken (Langhantel)

3 Sätze · 6–10 Wiederholungen

Pause: 2 Min. 30 Sek.

Seitheben (Kurzhantel)

3 Sätze · 12–15 Wiederholungen

Pause: 1 Min. 45 Sek.

Legs
Squat (Langhantel)

3 Sätze · 6–10 Wiederholungen

Pause: 2 Min. 30 Sek.

Erstellt von

hevy_articles

Ordner speichern

Link zum Ordner kopieren`);
    expect(plan.name).toBe("3-Day Push/Pull/Legs Split");
    expect(plan.days.map((d) => d.name)).toEqual(["Push", "Legs"]);
    expect(plan.days[0].exercises).toHaveLength(2);
    expect(plan.days[0].exercises[0]).toMatchObject({ name: "Bankdrücken (Langhantel)", sets: 3, repMin: 6, repMax: 10, restSeconds: 150 });
    expect(plan.days[0].exercises[1].restSeconds).toBe(105);
    expect(plan.days[1].exercises).toHaveLength(1);
  });

  it("kopierte Alpha-Progression-Seite", () => {
    const plan = parsePlanText(`Bullen mächtiger Plan
4 Tage
PUSH
8 Übungen · 13 Sätze
Bankdrücken · Multipresse
1 Satz · 10 Wdh
Seitheben · Kabelzug
2 Sätze · 10 Wdh
PULL
2 Übungen · 3 Sätze
Latzug weit mit Obergriff · Kabelzug
2 Sätze · 10 Wdh`);
    expect(plan.name).toBe("Bullen mächtiger Plan");
    expect(plan.days.map((d) => [d.name, d.exercises.length])).toEqual([
      ["PUSH", 2],
      ["PULL", 1],
    ]);
    expect(plan.days[0].exercises[1]).toMatchObject({ name: "Seitheben · Kabelzug", sets: 2, repMin: 10 });
  });

  it("Liste ohne Angaben: Übungen ohne Satzangaben, nichts erfunden", () => {
    const plan = parsePlanText("Push:\nBankdrücken\nSchulterdrücken\nDips");
    expect(plan.days[0].exercises.map((e) => [e.name, e.sets])).toEqual([
      ["Bankdrücken", null],
      ["Schulterdrücken", null],
      ["Dips", null],
    ]);
  });
});

describe("CSV", () => {
  it("Plan-Tabelle (deutsch, Semikolon)", () => {
    const plan = parsePlanCsv("Tag;Übung;Sätze;Wdh;RIR;Pause;Notiz;Supersatz\nPush;Bankdrücken;3;6-8;2;180;Schulterblätter fest;\nPush;Seitheben;3;12-15;1;60;;1\nPush;Face Pull;3;15;1;60;;1\nPull;Klimmzüge;4;6-10;;;;\n");
    expect(plan.days.map((d) => d.name)).toEqual(["Push", "Pull"]);
    expect(plan.days[0].exercises[0]).toMatchObject({ name: "Bankdrücken", sets: 3, repMin: 6, repMax: 8, rir: 2, restSeconds: 180, notes: "Schulterblätter fest" });
    expect(plan.days[0].exercises[1].supersetKey).toBe("c1");
    expect(plan.days[1].exercises[0]).toMatchObject({ rir: null, restSeconds: null });
  });

  it("Anführungszeichen und Kommas im Feld", () => {
    expect(parseCsv('a,b\n"x, y","z ""q"""\n')).toEqual([
      ["a", "b"],
      ["x, y", 'z "q"'],
    ]);
  });

  it("Hevy-Trainings-Export: letztes Training je Einheit, Aufwärmsätze und Supersätze", () => {
    const csv = [
      '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"',
      '"Push","2026-12-05T18:00:00Z","","","Bench Press (Barbell)","","","0","warmup","40","10","","",""',
      '"Push","2026-12-05T18:00:00Z","","","Bench Press (Barbell)","","","1","normal","80","8","","","8"',
      '"Push","2026-12-05T18:00:00Z","","","Bench Press (Barbell)","","","2","normal","80","7","","","9"',
      '"Push","2026-12-05T18:00:00Z","","","Lateral Raise (Dumbbell)","0","","0","normal","10","15","","",""',
      '"Push","2026-12-05T18:00:00Z","","","Triceps Pushdown","0","","0","normal","25","12","","",""',
      '"Push","2026-11-28T18:00:00Z","","","Bench Press (Barbell)","","","0","normal","77.5","8","","",""',
    ].join("\n");
    const plan = parsePlanCsv(csv);
    expect(plan.source).toBe("hevy_csv");
    expect(plan.days).toHaveLength(1);
    expect(plan.days[0].exercises).toHaveLength(3);
    expect(plan.days[0].exercises[0]).toMatchObject({ sets: 2, warmupSets: 1, repMin: 7, repMax: 8, weightKg: 80, rpe: 9 });
    expect(plan.days[0].exercises[1].supersetKey).toBe(plan.days[0].exercises[2].supersetKey);
    expect(plan.notes[0]).toMatch(/absolvierte Trainings/);
  });

  it("Strong-Export", () => {
    const csv = "Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE\n2026-12-01 18:00:00;Beine;1h;Squat (Barbell);W;60;5;0;0;;;\n2026-12-01 18:00:00;Beine;1h;Squat (Barbell);1;100;5;0;0;;;\n2026-12-01 18:00:00;Beine;1h;Squat (Barbell);2;100;5;0;0;;;\n";
    const plan = parsePlanCsv(csv);
    expect(plan.source).toBe("strong_csv");
    expect(plan.days[0]).toMatchObject({ name: "Beine" });
    expect(plan.days[0].exercises[0]).toMatchObject({ sets: 2, warmupSets: 1, repMin: 5, repMax: 5 });
  });
});

describe("JSON und Hevy-API", () => {
  const routine = {
    id: "r1",
    title: "Upper Body",
    folder_id: 42,
    exercises: [
      {
        index: 0,
        title: "Bench Press (Barbell)",
        rest_seconds: 120,
        notes: "Pause unten",
        exercise_template_id: "05293BCA",
        superset_id: null,
        sets: [
          { index: 0, type: "warmup", weight_kg: 40, reps: 10, rep_range: null },
          { index: 1, type: "normal", weight_kg: 80, reps: null, rep_range: { start: 6, end: 8 } },
          { index: 2, type: "normal", weight_kg: 80, reps: null, rep_range: { start: 6, end: 8 } },
          { index: 3, type: "dropset", weight_kg: 60, reps: null, rep_range: { start: 8, end: 12 } },
        ],
      },
      { index: 1, title: "Lateral Raise (Dumbbell)", rest_seconds: 60, notes: null, superset_id: 0, sets: [{ index: 0, type: "normal", reps: 15 }] },
      { index: 2, title: "Face Pull", rest_seconds: 60, notes: null, superset_id: 0, sets: [{ index: 0, type: "failure", reps: 15 }] },
    ],
  };

  it("Hevy-Routine: Sätze, Bereiche, Aufwärmsätze, Drop-Sätze, Supersätze, Pause, Notizen, Gewicht", () => {
    const plan = hevyRoutinesToPlan("Mein Ordner", [routine]);
    const [bench, raise, face] = plan.days[0].exercises;
    expect(bench).toMatchObject({ sets: 3, warmupSets: 1, dropSets: 1, repMin: 6, repMax: 12, restSeconds: 120, notes: "Pause unten", weightKg: 80 });
    expect(raise.supersetKey).toBe("h0");
    expect(face).toMatchObject({ supersetKey: "h0", failureSets: 1 });
    expect(plan.name).toBe("Mein Ordner");
  });

  it("JSON im Hevy-Format", () => {
    expect(parsePlanJson(JSON.stringify({ routines: [routine] })).days[0].exercises).toHaveLength(3);
  });

  it("Spotter-Format hin und zurück, ohne Gewichte und ohne Notizen (Standard)", () => {
    const file = toSpotterPlan("PPL", [
      {
        name: "Push",
        weekday: 0,
        planned_exercises: [
          { exercise_id: "barbell_bench_press", sets: 3, rep_min: 6, rep_max: 8, target_rir: "1.5", rest_seconds: 150, warmup_sets: 2, superset_group: null, notes: "privat" },
        ],
      },
    ], { includeNotes: false });
    expect(file.days[0].exercises[0].notes).toBeNull();
    expect(JSON.stringify(file)).not.toMatch(/weight|privat/i);
    const plan = parsePlanJson(JSON.stringify(file));
    expect(plan.days[0].exercises[0]).toMatchObject({ exerciseId: "barbell_bench_press", sets: 3, repMin: 6, repMax: 8, rir: 1.5, restSeconds: 150, warmupSets: 2 });
  });

  it("lehnt unbekanntes JSON ab", () => {
    expect(() => parsePlanJson('{"foo":1}')).toThrow(/Unbekanntes JSON-Format/);
    expect(() => parsePlanJson("kein json")).toThrow(/kein gültiges JSON/);
  });
});

describe("Links", () => {
  it("Alpha Progression (mit/ohne Sprache)", () => {
    expect(detectLink("https://alphaprogression.com/4R4fpu")).toMatchObject({ app: "alpha_progression", supported: true, code: "4R4fpu" });
    expect(detectLink("alphaprogression.com/de/4R4fpu")).toMatchObject({ supported: true, url: "https://alphaprogression.com/4R4fpu" });
    expect(detectLink("https://alphaprogression.com/de/blog")).toMatchObject({ supported: false });
  });
  it("Hevy, Strong, Boostcamp, unbekannt: ehrlich nicht unterstützt", () => {
    expect(detectLink("https://hevy.com/routine/GPmZyr7r4Em")).toMatchObject({ app: "hevy", supported: false });
    expect(detectLink("https://hevy.com/folder/1029011")).toMatchObject({ app: "hevy", supported: false });
    expect(detectLink("https://strong.app.link/abc")).toMatchObject({ app: "strong", supported: false });
    expect(detectLink("https://www.boostcamp.app/programs/x")).toMatchObject({ app: "boostcamp", supported: false });
    expect(detectLink("https://example.com/plan")).toMatchObject({ app: "unknown", supported: false });
    expect(detectLink("javascript:alert(1)")).toMatchObject({ supported: false });
    expect(detectLink("https://user:pw@alphaprogression.com/4R4fpu")).toMatchObject({ supported: false });
  });
  it("Spotter nur auf eigener Domain", () => {
    const t = "abcdefghijklmnopqrstuvwxyzAB";
    expect(detectLink(`https://spotter-ashy.vercel.app/share/plan/${t}`, ["spotter-ashy.vercel.app"])).toMatchObject({ app: "spotter", token: t });
    expect(detectLink(`https://evil.example/share/plan/${t}`, ["spotter-ashy.vercel.app"])).toMatchObject({ app: "unknown" });
    expect(detectLink("https://spotter-ashy.vercel.app/share/plan/kurz", ["spotter-ashy.vercel.app"])).toMatchObject({ supported: false });
  });
});
