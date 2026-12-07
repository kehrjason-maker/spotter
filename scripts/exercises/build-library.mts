/**
 * Baut die Übungsbibliothek aus der gemeinfreien Free Exercise DB (Unlicense).
 *
 * Eingaben:
 *  - data/sources/free-exercise-db/exercises.json (Original, gekürzt)
 *  - data/exercises/fedb-de-*.txt  (eigene deutsche Namen; dritte Spalte = bestehende Spotter-ID bei Dubletten)
 * Ausgaben:
 *  - src/lib/domain/exercises/library-data.ts        (kompakt, auch im Client)
 *  - src/lib/domain/exercises/library-instructions.ts (englische Original-Anleitungen, nur Server)
 *  - supabase/migrations/20261207000010_exercise_library.sql (Katalog-Zeilen für die Datenbank)
 *
 * Aufruf: pnpm exercises:build
 * Ableitungen (Muster, Ausstattung, Muskeln) sind regelbasiert und in den Tests stichprobenartig geprüft.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { EXERCISES } from "../../src/lib/domain/exercises/catalog-core";
import type { Equipment, MovementPattern } from "../../src/lib/domain/exercises/types";
import { MUSCLES, MUSCLE_LABELS_DE, MUSCLE_SIZE, type Muscle } from "../../src/lib/domain/muscles";

interface Src {
  id: string;
  name: string;
  force: string | null;
  level: "beginner" | "intermediate" | "expert";
  mechanic: "compound" | "isolation" | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
}

const root = new URL("../../", import.meta.url).pathname;
const src: Src[] = JSON.parse(readFileSync(root + "data/sources/free-exercise-db/exercises.json", "utf8"));

const names = new Map<string, { de: string; core?: string }>();
for (const f of readdirSync(root + "data/exercises").filter((f) => /^fedb-de-\d+\.txt$/.test(f)).sort()) {
  for (const line of readFileSync(root + "data/exercises/" + f, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const [id, de, core] = line.split("|");
    names.set(id, { de, core: core || undefined });
  }
}
const synonyms = new Map<string, string[]>();
for (const line of readFileSync(root + "data/exercises/synonyms.txt", "utf8").split("\n")) {
  if (!line.trim()) continue;
  const [id, list] = line.split("|");
  synonyms.set(id, list.split(";").map((x) => x.trim()).filter(Boolean));
}
const coreIds = new Set(EXERCISES.map((e) => e.id));

const slug = (id: string) =>
  id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

function category(s: Src): "strength" | "cardio" | "mobility" {
  if (s.category === "stretching") return "mobility";
  if (s.category === "cardio") return "cardio";
  return "strength";
}

const has = (n: string, ...words: (string | RegExp)[]) => words.some((w) => (typeof w === "string" ? n.includes(w) : w.test(n)));

export function patternOf(s: Src): MovementPattern {
  const n = s.name.toLowerCase();
  const cat = category(s);
  if (cat === "mobility") return "mobility";
  if (cat === "cardio") return "cardio";
  if (s.category === "plyometrics") return "plyometric";
  if (has(n, "calf", "tibialis")) return "calf_raise";
  if (has(n, "shrug") && !has(n, "clean shrug", "snatch shrug")) return "shrug";
  if (has(n, "clean", "snatch", "jerk", "rack delivery")) return "olympic";
  if (has(n, "abduct", "monster walk", "side leg raise")) return "hip_abduction";
  if (has(n, "walk", "carry", "drag", "yoke", "sled push", "prowler", "power stairs") && !has(n, "curl", "lunge")) return "carry";
  if (has(n, "get-up")) return "other";
  if (has(n, "wrist", "finger curl", "plate pinch", "hand squeeze", "pronation", "supination", "wrist roller", "one handed hang")) return "wrist";
  if (has(n, "glute-ham", "glute ham", "leg curl", "hamstring curl", "hamstring slides", "ball leg curl", "prone manual hamstring")) return "knee_flexion";
  if (has(n, "leg extension", "sissy")) return "knee_extension";
  if (has(n, "abduct", "monster walk", "side leg raise")) return "hip_abduction";
  if (has(n, "adduct")) return "hip_adduction";
  if (has(n, "external rotation", "internal rotation", "cuban press")) return "shoulder_rotation";
  if (has(n, "twist", "wood chop", "cable lift", "judo", "landmine 180", "windmill", "pirate", "car drivers", "side bend", "spell caster", "medicine ball full")) return "rotation";
  if (has(n, "step-up", "step up")) return "lunge";
  if (n === "leg lift") return "hip_extension";
  if (has(n, "plank", "side bridge", "pallof", "dead bug", "vacuum", "fallout", "isometric", "balance", "body-up", "bird", "hollow", "bear crawl", "spider crawl")) return "core_stability";
  if (has(n, "crunch", "sit-up", "situp", "leg raise", "knee raise", "hip raise on parallel", "pull-in", "tuck", "jackknife", "rollout", "ab roller", "flutter", "heel touch", "elbow to knee", "toe touch", "cocoon", "leg lift", "hanging pike", "bottoms up", "scissor", "butt-ups", "air bike", "gorilla chin", "leg tucks"))
    return "core_flexion";
  if (has(n, "hip thrust", "glute bridge", "hip bridge", "butt lift", "hip lift", "hip raise", "glute kickback", "cable kickback", "pull through", "hip extension", "reverse hyper", "hyperextension", "back extension", "superman", "rear leg raise", "bent-knee hip"))
    return "hip_extension";
  if (has(n, "lunge", "split squat", "step-up", "step up", "pistol", "single-leg high box", "one leg barbell squat", "single-leg squat")) return "lunge";
  if (has(n, "squat", "leg press", "hack", "thruster")) return "squat";
  if (has(n, "deadlift", "good morning", "swing", "stiff", "rack pull", "romanian", "atlas", "keg", "tire flip", "log lift", "car deadlift", "sandbag")) return "hinge";
  if (has(n, "reverse fly", "reverse flye", "rear delt", "rear lateral", "back flyes", "reverse machine fly", "bent over low-pulley", "face pull", "pull apart", "sled reverse")) return "rear_delt_fly";
  if (has(n, "fly", "flye", "crossover", "cross over", "butterfly", "pec deck", "iron cross", "svend", "chest squeeze")) return "chest_fly";
  if (has(n, /upright.*row/, "lateral", "deltoid raise", "side laterals", "power partials", "scaption", "around the world")) return "shoulder_abduction";
  if (has(n, "front raise", "front cable raise", "front dumbbell raise", "front plate raise", "front two-dumbbell", "front incline dumbbell raise", "dumbbell raise", "front delt raise", "straight raises", "front barbell raise", "incline shoulder raise", "alternating deltoid"))
    return "shoulder_flexion";
  if (has(n, "curl") && !has(n, "triceps")) return "elbow_flexion";
  if (has(n, "tricep", "skull", "pushdown", "kickback", "jm press", "tate press", "extension", "body tricep press")) return "elbow_extension";
  if (has(n, "pullover", "straight-arm pulldown")) return "vertical_pull";
  if (has(n, "pull-up", "pullup", "pull up", /\bchin/, "pulldown", "muscle up", "muscle-up", "rope climb", "london bridge", "scapular pull")) return "vertical_pull";
  if (has(n, "row", "bench pull")) return "horizontal_pull";
  if (has(n, "shoulder press", "military", "overhead press", "arnold", "push press", "handstand", "behind neck", "behind the neck", "bradford", "kettlebell press", "seated press", "para press", "see-saw", "seesaw", "alternating dumbbell press", "palms-in dumbbell press", "palm-in one-arm", "standing dumbbell press", "seated dumbbell press", "anti-gravity", "landmine linear", "linear jammer", "circus bell", "log"))
    return "vertical_push";
  if (has(n, "bench", "chest press", "floor press", "push-up", "pushup", "push up", "dip", "board press", "pin press", "chain press", "neck press", "guillotine", "decline smith", "close-grip", "drop push", "clock push", "wide-grip"))
    return "horizontal_push";
  return "other";
}

function equipmentOf(s: Src): Equipment[] {
  const n = s.name.toLowerCase();
  const out = new Set<Equipment>();
  const e = s.equipment;
  if (n.includes("smith")) out.add("smith_machine");
  else if (e === "barbell") out.add("barbell");
  else if (e === "dumbbell") out.add("dumbbell");
  else if (e === "cable") out.add("cable");
  else if (e === "machine") out.add(category(s) === "cardio" ? "cardio_machine" : "machine");
  else if (e === "kettlebells") out.add("kettlebell");
  else if (e === "bands") out.add("band");
  else if (e === "e-z curl bar") out.add("ez_bar");
  else if (e === "medicine ball") out.add("medicine_ball");
  else if (e === "exercise ball") out.add("exercise_ball");
  else if (e === "foam roll") out.add("foam_roller");
  else if (e === "body only") out.add("bodyweight");
  // „other“/fehlend: nach Name zuordnen
  if (e === "other" || e === null) {
    if (has(n, "smr")) out.add("foam_roller");
    else if (has(n, "suspended", "with straps")) out.add("suspension_trainer");
    else if (has(n, "trap bar")) out.add("trap_bar");
    else if (has(n, "pull-up", "pullup", "pull up", /\bchin/, "muscle up", "muscle-up", "hang", "pulldowns")) out.add("pullup_bar");
    else if (has(n, "bench dip")) out.add("bench");
    else if (has(n, "ring dip")) out.add("suspension_trainer");
    else if (has(n, "farmers")) out.add("dumbbell");
    else if (has(n, "chain")) out.add("strongman");
    else if (has(n, "dip", "parallel bars")) out.add("dip_station");
    else if (has(n, "box", "bench sprint", "depth jump", "incline push-up depth", "single leg push-off", "hurdle", "cone", "stride jump", "quick leap", "single-leg hop", "single-leg lateral")) out.add(has(n, "hurdle", "cone", "hop", "stride", "leap") ? "bodyweight" : "plyo_box");
    else if (has(n, "atlas", "keg", "tire", "log", "yoke", "rickshaw", "conan", "circus", "car deadlift", "crucifix", "sled", "drag", "prowler", "power stairs", "sandbag", "axle", "farmers", "sledgehammer", "heavy bag", "battling", "bear crawl")) out.add("strongman");
    else if (has(n, "plate", "otis", "svend", "neck resistance", "car drivers")) out.add("barbell");
    else if (has(n, "rope climb", "london bridges", "rope jumping")) out.add("bodyweight");
    else if (has(n, "ab roller")) out.add("bodyweight");
    else if (has(n, "bicycling", "skating", "trail")) out.add("cardio_machine");
    else out.add("bodyweight");
  }
  if (has(n, "bench", "incline", "decline", "preacher", "lying") && (out.has("barbell") || out.has("dumbbell") || out.has("ez_bar") || out.has("kettlebell"))) out.add("bench");
  if ((out.has("barbell") || out.has("smith_machine")) && has(n, "squat", "bench press", "military", "shoulder press", "rack pull", "pin press", "board press") && !has(n, "dumbbell")) {
    if (out.has("barbell")) out.add("rack");
  }
  if (has(n, "sled")) {
    out.delete("bodyweight");
    out.add("strongman");
  }
  if (out.size > 1) out.delete("bodyweight");
  return [...out];
}

function deltOf(n: string): Muscle {
  if (has(n, "rear", "reverse fl", "back fl", "face pull", "pull apart", "reverse machine", "bent over low-pulley", "external rotation")) return "rear_delts";
  if (has(n, "lateral", "side lateral", "upright", "deltoid raise", "scaption", "power partials", "iron cross")) return "side_delts";
  return "front_delts";
}

function musclesOf(list: string[], n: string): Muscle[] {
  const out = new Set<Muscle>();
  for (const m of list) {
    const mapped: Muscle | null =
      m === "abdominals"
        ? "abs"
        : m === "shoulders"
          ? deltOf(n)
          : m === "middle back" || m === "traps"
            ? "upper_back"
            : m === "lower back"
              ? "lower_back"
              : m === "quadriceps"
                ? "quads"
                : m === "abductors"
                  ? "glutes"
                  : m === "neck"
                    ? null
                    : (["chest", "lats", "biceps", "triceps", "forearms", "hamstrings", "glutes", "calves", "adductors"] as const).find((x) => x === m) ?? null;
    if (mapped) out.add(mapped);
  }
  return [...out];
}

function loadModeOf(s: Src, pattern: MovementPattern): "time" | "assisted" | undefined {
  const n = s.name.toLowerCase();
  if (pattern === "mobility") return "time";
  if (has(n, "band assisted", "band_assisted")) return "assisted";
  if (s.force === "static" && category(s) === "strength" && has(n, "plank", "bridge", "hang", "isometric", "vacuum", "balance", "hold", "squeeze")) return "time";
  if (has(n, "plank", "side bridge", "farmers", "yoke", "carry", "battling ropes", "stomach vacuum")) return "time";
  return undefined;
}

const INCREMENT: Partial<Record<Equipment, number>> = {
  barbell: 2.5,
  smith_machine: 2.5,
  trap_bar: 2.5,
  ez_bar: 2.5,
  dumbbell: 2,
  kettlebell: 4,
  cable: 2.5,
  machine: 5,
  medicine_ball: 1,
};

interface Built {
  id: string;
  nameDe: string;
  nameEn: string;
  synonyms: string[];
  primary: Muscle[];
  secondary: Muscle[];
  equipment: Equipment[];
  pattern: MovementPattern;
  mechanics: "compound" | "isolation";
  category: "strength" | "cardio" | "mobility";
  difficulty: 1 | 2 | 3;
  loadIncrementKg: number;
  setupMinutes: number;
  unilateral?: true;
  loadMode?: "time" | "assisted";
  sourceRef: string;
  instructionsEn: string[];
}

const built: Built[] = [];
const mappedToCore: Record<string, string> = {};
const used = new Set(coreIds);
for (const s of src) {
  const nm = names.get(s.id);
  if (!nm) throw new Error(`Kein deutscher Name für ${s.id}`);
  if (nm.core) {
    if (!coreIds.has(nm.core)) throw new Error(`Unbekannte Kern-ID ${nm.core} für ${s.id}`);
    mappedToCore[s.id] = nm.core;
    continue;
  }
  let id = slug(s.id);
  if (used.has(id)) id = `${id}_fedb`;
  if (used.has(id)) throw new Error(`Doppelte ID ${id}`);
  used.add(id);
  const n = s.name.toLowerCase();
  let pattern = patternOf(s);
  if (pattern === "hip_extension" && s.primaryMuscles[0] === "abdominals") pattern = "core_flexion";
  const equipment = equipmentOf(s);
  const cat = category(s);
  let primary = musclesOf(s.primaryMuscles, n);
  const secondary = musclesOf(s.secondaryMuscles, n).filter((m) => !primary.includes(m));
  const mechanics = s.mechanic ?? (cat === "mobility" || pattern === "elbow_flexion" || pattern === "elbow_extension" ? "isolation" : "compound");
  const inc = Math.max(0, ...equipment.map((e) => INCREMENT[e] ?? 0));
  const loadMode = loadModeOf(s, pattern);
  if (!primary.length && cat === "strength" && pattern === "other") primary = [];
  built.push({
    id,
    nameDe: nm.de,
    nameEn: s.name,
    synonyms: synonyms.get(s.id) ?? [],
    primary,
    secondary,
    equipment,
    pattern,
    mechanics,
    category: cat,
    difficulty: s.level === "beginner" ? 1 : s.level === "intermediate" ? 2 : 3,
    loadIncrementKg: loadMode === "time" || cat !== "strength" ? 0 : inc,
    setupMinutes: equipment.some((e) => e === "barbell" || e === "smith_machine" || e === "strongman") ? 1.5 : equipment.some((e) => e === "machine" || e === "cable") ? 0.5 : 0,
    ...(has(n, "one-arm", "one arm", "single-arm", "single arm", "one-leg", "one leg", "single-leg", "single leg", "one-legged") ? { unilateral: true as const } : {}),
    ...(loadMode ? { loadMode } : {}),
    sourceRef: s.id,
    instructionsEn: s.instructions,
  });
}
built.sort((a, b) => a.nameDe.localeCompare(b.nameDe, "de"));

// ── library-data.ts (Client): kompakte Tupel ──
const P = [...new Set(built.map((b) => b.pattern))].sort();
const lines = [
  "// AUTOMATISCH ERZEUGT durch scripts/exercises/build-library.mts – nicht manuell bearbeiten.",
  "// Quelle: Free Exercise DB (https://github.com/yuhonas/free-exercise-db), The Unlicense (gemeinfrei).",
  "// Deutsche Namen: eigene Übersetzung (data/exercises). Muster/Ausstattung/Muskeln regelbasiert abgeleitet.",
  'import type { Equipment, Exercise, MovementPattern } from "./types";',
  'import type { Muscle } from "../muscles";',
  "",
  "type Row = [id: string, nameDe: string, nameEn: string, synonyms: string, primary: string, secondary: string, equipment: string, pattern: number, flags: string, increment: number, setup: number];",
  `const PATTERNS: MovementPattern[] = ${JSON.stringify(P)};`,
  "",
  "/** flags: c/i = compound/isolation, s/k/m = strength/cardio/mobility, 1–3 = Schwierigkeit, u = einseitig, t = Zeit, a = unterstützt */",
  "const ROWS: Row[] = [",
  ...built.map((b) => {
    const flags =
      (b.mechanics === "compound" ? "c" : "i") +
      (b.category === "strength" ? "s" : b.category === "cardio" ? "k" : "m") +
      b.difficulty +
      (b.unilateral ? "u" : "") +
      (b.loadMode === "time" ? "t" : b.loadMode === "assisted" ? "a" : "");
    return "  " + JSON.stringify([b.id, b.nameDe, b.nameEn, b.synonyms.join(";"), b.primary.join(" "), b.secondary.join(" "), b.equipment.join(" "), P.indexOf(b.pattern), flags, b.loadIncrementKg, b.setupMinutes]) + ",";
  }),
  "];",
  "",
  "const split = (s: string) => (s ? s.split(\" \") : []);",
  "",
  "export const LIBRARY_EXERCISES: Exercise[] = ROWS.map(([id, nameDe, nameEn, synonyms, primary, secondary, equipment, pattern, flags, increment, setup]) => ({",
  "  id,",
  "  nameDe,",
  "  nameEn,",
  '  synonyms: synonyms ? synonyms.split(";") : [],',
  "  primary: split(primary) as Muscle[],",
  "  secondary: split(secondary) as Muscle[],",
  "  equipment: split(equipment) as Equipment[],",
  "  pattern: PATTERNS[pattern],",
  '  mechanics: flags[0] === "c" ? "compound" : "isolation",',
  '  category: flags[1] === "s" ? "strength" : flags[1] === "k" ? "cardio" : "mobility",',
  "  difficulty: Number(flags[2]) as 1 | 2 | 3,",
  "  instructionsDe: null,",
  "  commonMistakesDe: [],",
  "  alternatives: [],",
  "  jointStress: [],",
  "  loadIncrementKg: increment,",
  "  setupMinutes: setup,",
  '  ...(flags.includes("u") ? { unilateral: true } : {}),',
  '  ...(flags.includes("t") ? { loadMode: "time" as const } : flags.includes("a") ? { loadMode: "assisted" as const } : {}),',
  '  source: "free-exercise-db" as const,',
  "}));",
  "",
  "/** Quell-IDs der Free Exercise DB, die auf bestehende Spotter-Übungen abgebildet sind (Import-Zuordnung). */",
  `export const FEDB_TO_CORE: Record<string, string> = ${JSON.stringify(mappedToCore)};`,
  "",
];
writeFileSync(root + "src/lib/domain/exercises/library-data.ts", lines.join("\n"));

// ── library-load-modes.ts: winzige Tabelle für den Workout-Speicher (ohne ganze Bibliothek im Bundle) ──
const modes: Record<string, string> = {};
for (const b of built) if (b.loadMode) modes[b.id] = b.loadMode;
writeFileSync(
  root + "src/lib/domain/exercises/library-load-modes.ts",
  [
    "// AUTOMATISCH ERZEUGT durch scripts/exercises/build-library.mts – nicht manuell bearbeiten.",
    `export const LIBRARY_LOAD_MODES: Record<string, "time" | "assisted"> = ${JSON.stringify(modes)};`,
    "",
  ].join("\n"),
);

// ── library-instructions.ts (nur Server) ──
const instr: Record<string, string[]> = {};
for (const b of built) instr[b.id] = b.instructionsEn;
const coreInstr: Record<string, string[]> = {};
for (const s of src) if (mappedToCore[s.id]) coreInstr[mappedToCore[s.id]] = s.instructions;
writeFileSync(
  root + "src/lib/domain/exercises/library-instructions.ts",
  [
    "// AUTOMATISCH ERZEUGT durch scripts/exercises/build-library.mts – nicht manuell bearbeiten.",
    "// Englische Original-Anleitungen der Free Exercise DB (The Unlicense, gemeinfrei). Nur serverseitig importieren.",
    'import "server-only";',
    "",
    `const INSTRUCTIONS: Record<string, string[]> = ${JSON.stringify({ ...coreInstr, ...instr })};`,
    "",
    "export function instructionsEn(id: string): string[] | null {",
    "  return INSTRUCTIONS[id] ?? null;",
    "}",
    "",
  ].join("\n"),
);

// ── Migration: Katalog-Zeilen ──
const q = (v: string | null) => (v === null ? "null" : `'${v.replace(/'/g, "''")}'`);
const arr = (a: readonly string[]) => (a.length ? `array[${a.map(q).join(",")}]::text[]` : "'{}'::text[]");
const sql = [
  "-- Übungsbibliothek: gemeinfreie Free Exercise DB (The Unlicense), deutsche Namen von Spotter.",
  "-- AUTOMATISCH ERZEUGT durch scripts/exercises/build-library.mts. Rein additiv: bestehende IDs bleiben unverändert.",
  "",
  "-- Muskelgruppen sicherstellen (sonst nur über seed.sql angelegt; bestehende Zeilen bleiben unverändert).",
  "insert into public.muscle_groups (id, name_de, size) values",
  MUSCLES.map((m) => `  (${q(m)}, ${q(MUSCLE_LABELS_DE[m])}, ${q(MUSCLE_SIZE[m])})`).join(",\n") + "\non conflict (id) do nothing;",
  "",
  "alter table public.exercises add column if not exists source text;",
  "alter table public.exercises add column if not exists source_ref text;",
  "",
  "insert into public.exercises (id, name_de, name_en, synonyms, equipment, pattern, mechanics, category, difficulty, instructions_de, common_mistakes_de, alternatives, joint_stress, load_increment_kg, source, source_ref) values",
  built
    .map(
      (b) =>
        `  (${q(b.id)}, ${q(b.nameDe)}, ${q(b.nameEn)}, ${arr(b.synonyms)}, ${arr(b.equipment)}, ${q(b.pattern)}, ${q(b.mechanics)}, ${q(b.category)}, ${b.difficulty}, null, '{}'::text[], '{}'::text[], '{}'::text[], ${b.loadIncrementKg}, 'free-exercise-db', ${q(b.sourceRef)})`,
    )
    .join(",\n") + "\non conflict (id) do nothing;",
  "",
  "insert into public.exercise_muscles (exercise_id, muscle_id, role) values",
  built
    .flatMap((b) => [...b.primary.map((m) => `  (${q(b.id)}, ${q(m)}, 'primary')`), ...b.secondary.map((m) => `  (${q(b.id)}, ${q(m)}, 'secondary')`)])
    .join(",\n") + "\non conflict do nothing;",
  "",
  "-- Herkunft der bereits vorhandenen, abgebildeten Kern-Übungen vermerken (nur Verweis, Inhalte bleiben).",
  ...Object.entries(mappedToCore).map(([ref, id]) => `update public.exercises set source_ref = ${q(ref)} where id = ${q(id)} and owner_id is null and source_ref is null;`),
  "",
];
writeFileSync(root + "supabase/migrations/20261207000010_exercise_library.sql", sql.join("\n"));

const byPattern: Record<string, number> = {};
for (const b of built) byPattern[b.pattern] = (byPattern[b.pattern] ?? 0) + 1;
console.log(`Bibliothek: ${built.length} neue Übungen, ${Object.keys(mappedToCore).length} auf Kern-IDs abgebildet, gesamt ${built.length + coreIds.size}`);
console.log(byPattern);
