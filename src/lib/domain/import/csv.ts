/**
 * CSV-Import. Unterstützt
 * - Plan-Tabellen (eine Zeile je Übung: Tag, Übung, Sätze, Wiederholungen …; Deutsch/Englisch),
 * - Satz-Tabellen (eine Zeile je Satz), z. B. Trainings-Exporte von Hevy und Strong:
 *   Diese enthalten keine Pläne, sondern absolvierte Trainings. Spotter leitet je Einheit
 *   (Workout-Name) den Aufbau aus dem jeweils letzten Training ab und kennzeichnet das.
 */
import { parsePrescription, parseRestSeconds } from "./prescription";
import { normalize } from "../search/fuzzy";
import { cleanText, emptyExercise, IMPORT_LIMITS, type ImportedDay, type ImportedExercise, type ImportedPlan, type ImportSource } from "./types";

export class CsvFormatError extends Error {}

/** RFC-4180-Parser (Anführungszeichen, Zeilenumbrüche in Feldern). */
export function parseCsv(input: string, delimiter?: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delim =
    delimiter ??
    ([";", ",", "\t"] as const).map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
    if (rows.length > 5000) throw new CsvFormatError("Die Datei hat zu viele Zeilen (max. 5000).");
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

type Col =
  | "day" | "exercise" | "sets" | "reps" | "repMin" | "repMax" | "rir" | "rpe" | "rest" | "notes"
  | "superset" | "weight" | "weightLb" | "setType" | "setIndex" | "date" | "duration" | "equipment";

const HEADERS: Record<Col, string[]> = {
  day: ["tag", "day", "workout", "workout name", "title", "routine", "einheit", "training", "trainingstag"],
  exercise: ["uebung", "exercise", "exercise name", "exercise title", "name", "uebungsname"],
  sets: ["saetze", "sets", "satzanzahl", "anzahl saetze", "arbeitssaetze"],
  reps: ["wdh", "reps", "wiederholungen", "repetitions", "wdh bereich", "rep range"],
  repMin: ["wdh von", "reps min", "rep min", "min reps", "wiederholungen von", "rep range start"],
  repMax: ["wdh bis", "reps max", "rep max", "max reps", "wiederholungen bis", "rep range end"],
  rir: ["rir", "ziel rir", "target rir"],
  rpe: ["rpe", "ziel rpe", "target rpe"],
  rest: ["pause", "rest", "rest seconds", "pause s", "pause sekunden", "pause sek", "rest time", "satzpause"],
  notes: ["notiz", "notes", "exercise notes", "hinweis", "notizen", "anmerkung"],
  superset: ["supersatz", "superset", "superset id", "superset gruppe"],
  weight: ["gewicht", "weight kg", "kg", "gewicht kg", "last kg"],
  weightLb: ["weight lbs", "weight lb", "lbs"],
  setType: ["satztyp", "set type"],
  setIndex: ["set index", "set order", "satz nr", "satznummer", "satz"],
  date: ["date", "datum", "start time", "start"],
  duration: ["seconds", "duration seconds", "dauer s", "dauer"],
  equipment: ["equipment", "geraet", "ausruestung"],
};

function mapHeader(header: string[]): Partial<Record<Col, number>> {
  const out: Partial<Record<Col, number>> = {};
  header.forEach((h, i) => {
    const n = normalize(h.replace(/_/g, " ").replace(/\(([^)]*)\)/g, " $1"));
    for (const [col, names] of Object.entries(HEADERS) as [Col, string[]][]) {
      if (out[col] === undefined && names.includes(n)) out[col] = i;
    }
  });
  return out;
}

function numOrNull(s: string | undefined): number | null {
  if (s === undefined) return null;
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function detectSource(header: string[], fallback: ImportSource): ImportSource {
  const h = header.map((x) => normalize(x.replace(/_/g, " ")));
  if (h.includes("exercise title") && h.includes("set type")) return "hevy_csv";
  if (h.includes("workout name") && h.includes("exercise name") && h.includes("set order")) return "strong_csv";
  return fallback;
}

interface Row {
  day: string;
  exercise: string;
  cells: string[];
}

export function parsePlanCsv(input: string): ImportedPlan {
  if (input.length > IMPORT_LIMITS.maxFileBytes) throw new CsvFormatError("Die Datei ist zu groß (max. 512 KB).");
  const rows = parseCsv(input);
  if (rows.length < 2) throw new CsvFormatError("Die CSV-Datei enthält keine Datenzeilen.");
  const header = rows[0];
  const col = mapHeader(header);
  if (col.exercise === undefined) throw new CsvFormatError("Keine Spalte für die Übung gefunden (z. B. „Übung“ oder „Exercise“).");
  const source = detectSource(header, "csv");
  const get = (cells: string[], c: Col) => (col[c] === undefined ? undefined : cells[col[c]!]);
  const notes: string[] = [];

  let data: Row[] = rows.slice(1).map((cells) => ({
    day: cleanText(get(cells, "day") ?? "", 40),
    exercise: cleanText(get(cells, "exercise") ?? "", IMPORT_LIMITS.maxNameChars),
    cells,
  }));
  data = data.filter((r) => r.exercise);

  // Trainings-Export: nur das jeweils letzte Training je Einheit verwenden
  const history = col.date !== undefined && col.sets === undefined;
  if (history) {
    const latest = new Map<string, string>();
    for (const r of data) {
      const d = get(r.cells, "date") ?? "";
      const k = r.day || "Training";
      if (!latest.has(k) || toTime(d) > toTime(latest.get(k)!)) latest.set(k, d);
    }
    data = data.filter((r) => (get(r.cells, "date") ?? "") === latest.get(r.day || "Training"));
    notes.push(
      "Die Datei enthält absolvierte Trainings, keinen Plan. Übernommen wurde je Einheit der Aufbau des letzten Trainings (Übungen, Satzanzahl, tatsächliche Wiederholungen als Bereich). Bitte prüfen.",
    );
  }

  const perSet = col.sets === undefined && (col.setIndex !== undefined || col.setType !== undefined || hasRepeats(data));
  const days = new Map<string, ImportedDay>();
  const order: string[] = [];
  const dayOf = (name: string) => {
    const key = name || "Tag 1";
    if (!days.has(key)) {
      days.set(key, { name: name || null, weekday: null, exercises: [] });
      order.push(key);
    }
    return days.get(key)!;
  };

  if (perSet) {
    // Aufeinanderfolgende Zeilen derselben Übung bilden eine Übung
    let current: { ex: ImportedExercise; day: string; reps: number[]; weights: number[]; rpes: number[]; durations: number[] } | null = null;
    const finish = () => {
      if (!current) return;
      const c = current;
      c.ex.repMin = c.reps.length ? Math.min(...c.reps) : null;
      c.ex.repMax = c.reps.length ? Math.max(...c.reps) : null;
      c.ex.weightKg = c.weights.length ? Math.max(...c.weights) : null;
      c.ex.rpe = c.rpes.length ? Math.max(...c.rpes) : null;
      c.ex.durationSeconds = c.durations.length ? Math.max(...c.durations) : null;
      current = null;
    };
    for (const r of data) {
      if (!current || current.day !== r.day || current.ex.name !== r.exercise) {
        finish();
        const ex = emptyExercise(r.exercise);
        ex.sets = 0;
        ex.warmupSets = 0;
        const ss = get(r.cells, "superset")?.trim();
        ex.supersetKey = ss ? `c${ss}` : null;
        const note = get(r.cells, "notes");
        ex.notes = note ? cleanText(note, IMPORT_LIMITS.maxNoteChars) || null : null;
        dayOf(r.day).exercises.push(ex);
        current = { ex, day: r.day, reps: [], weights: [], rpes: [], durations: [] };
      }
      const type = normalize(get(r.cells, "setType") ?? get(r.cells, "setIndex") ?? "");
      if (type === "warmup" || type === "w" || type === "aufwaermen" || type === "aufwaermsatz") {
        current.ex.warmupSets = (current.ex.warmupSets ?? 0) + 1;
        continue;
      }
      current.ex.sets = (current.ex.sets ?? 0) + 1;
      if (type === "dropset" || type === "d" || type === "drop") current.ex.dropSets++;
      if (type === "failure" || type === "f") current.ex.failureSets++;
      const reps = numOrNull(get(r.cells, "reps"));
      if (reps !== null && reps > 0) current.reps.push(Math.round(reps));
      const w = numOrNull(get(r.cells, "weight"));
      if (w !== null && w > 0) current.weights.push(w);
      const rpe = numOrNull(get(r.cells, "rpe"));
      if (rpe !== null && rpe >= 1 && rpe <= 10) current.rpes.push(rpe);
      const dur = numOrNull(get(r.cells, "duration"));
      if (dur !== null && dur > 0) current.durations.push(Math.round(dur));
    }
    finish();
    if (col.weightLb !== undefined) notes.push("Gewichte in Pfund wurden nicht übernommen.");
  } else {
    for (const r of data) {
      const ex = emptyExercise(r.exercise);
      const equipment = get(r.cells, "equipment");
      if (equipment?.trim()) ex.name = cleanText(`${r.exercise} · ${equipment}`, IMPORT_LIMITS.maxNameChars);
      ex.sets = intOrNull(get(r.cells, "sets"));
      const repsText = get(r.cells, "reps");
      if (repsText) {
        const p = parsePrescription(`${repsText} Wdh`);
        ex.repMin = p.repMin;
        ex.repMax = p.repMax;
      }
      ex.repMin = intOrNull(get(r.cells, "repMin")) ?? ex.repMin;
      ex.repMax = intOrNull(get(r.cells, "repMax")) ?? ex.repMax ?? ex.repMin;
      ex.rir = numOrNull(get(r.cells, "rir"));
      ex.rpe = numOrNull(get(r.cells, "rpe"));
      const rest = get(r.cells, "rest");
      ex.restSeconds = rest?.trim() ? parseRestSeconds(/[a-z:]/i.test(rest) ? rest : `${rest}s`) : null;
      const note = get(r.cells, "notes");
      ex.notes = note ? cleanText(note, IMPORT_LIMITS.maxNoteChars) || null : null;
      const ss = get(r.cells, "superset")?.trim();
      ex.supersetKey = ss ? `c${ss}` : null;
      const w = numOrNull(get(r.cells, "weight"));
      ex.weightKg = w !== null && w > 0 ? w : null;
      dayOf(r.day).exercises.push(ex);
    }
  }
  const out = order.map((k) => days.get(k)!).filter((d) => d.exercises.length);
  if (!out.length) throw new CsvFormatError("Keine Übungen in der Datei gefunden.");
  return { source, name: null, days: out, notes, unavailable: history ? ["Pausenzeiten (nicht im Trainings-Export)", "RIR"] : [] };
}

function intOrNull(s: string | undefined): number | null {
  const n = numOrNull(s);
  return n === null || n <= 0 ? null : Math.round(n);
}

function hasRepeats(rows: Row[]): boolean {
  for (let i = 1; i < rows.length; i++) if (rows[i].exercise === rows[i - 1].exercise && rows[i].day === rows[i - 1].day) return true;
  return false;
}

function toTime(s: string): number {
  const t = Date.parse(s);
  if (Number.isFinite(t)) return t;
  // „06 Dez 2026, 18:30“ o. ä.: Reihenfolge der Datei als Ersatz
  return 0;
}
