/**
 * Freitext-Import: eingefügte Pläne aus Notizen, Chats oder kopierten Freigabeseiten
 * (z. B. Hevy- oder Alpha-Progression-Seite markieren und kopieren).
 *
 * Erkennt Tage (Überschriften), Übungen mit Angaben in derselben oder der folgenden Zeile,
 * Pausenzeilen, Notizen und Supersätze (A1/A2). Nicht erkannte Zeilen werden gemeldet, nie geraten.
 */
import { canonicalLine, hasPrescription, isRestOnly, parsePrescription, type ParsedPrescription } from "./prescription";
import { matchExercise } from "./matching";
import { cleanText, emptyExercise, IMPORT_LIMITS, type ImportedDay, type ImportedExercise, type ImportedPlan, type ImportSource } from "./types";

const WEEKDAYS: [RegExp, number][] = [
  [/\b(montag|monday|mo\.?)\b/i, 0],
  [/\b(dienstag|tuesday|di\.?)\b/i, 1],
  [/\b(mittwoch|wednesday|mi\.?)\b/i, 2],
  [/\b(donnerstag|thursday|do\.?)\b/i, 3],
  [/\b(freitag|friday|fr\.?)\b/i, 4],
  [/\b(samstag|saturday|sa\.?)\b/i, 5],
  [/\b(sonntag|sunday|so\.?)\b/i, 6],
];

const STRONG_HEADER =
  /^(#{1,6}\s*)?(((tag|day|einheit|workout|training|session)\s*[a-z0-9]{0,3}\b)|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|monday|tuesday|wednesday|thursday|friday|saturday|sunday|push|pull|legs?|beine|oberk[öo]rper|unterk[öo]rper|upper|lower|ganzk[öo]rper|full ?body|brust|r[üu]cken|schultern|arme|chest|back|shoulders|arms)\b/i;

/** Zeilen fremder Seiten, die nichts mit dem Plan zu tun haben. */
const NOISE = [
  /^\d+\s*(übungen|uebungen|exercises|tage|days|routinen|routines)\b/i,
  /^(erstellt von|created by|ordner speichern|save folder|routine speichern|save routine|link zum .* kopieren|copy link|in der app öffnen|open in app|am computer\??|qr code scannen\.?|dieser plan wurde über .* geteilt\.?|um diesen .* herunter\.?)/i,
  /^(download|herunterladen|get the app)\b/i,
];

const NOTE = /^(notiz|note|hinweis|tipp|tip|anmerkung)\s*:\s*(.+)$/i;
const SUPERSET_PREFIX = /^([A-H])([1-9])\s*[.):-]?\s+/;
const LIST_PREFIX = /^(\d{1,2}[.)]\s+|[-*•]\s+|\[\s?\]\s+)/;

function weekdayOf(line: string): number | null {
  for (const [re, d] of WEEKDAYS) if (re.test(line)) return d;
  return null;
}

function fromParsed(name: string, p: ParsedPrescription): ImportedExercise {
  const e = emptyExercise(cleanText(name, IMPORT_LIMITS.maxNameChars));
  e.sets = p.sets;
  e.repMin = p.repMin;
  e.repMax = p.repMax;
  e.rir = p.failure && p.rir === null ? 0 : p.rir;
  e.rpe = p.rpe;
  e.restSeconds = p.restSeconds;
  e.weightKg = p.weightKg;
  e.warmupSets = p.warmupSets;
  e.dropSets = p.dropSets;
  e.failureSets = p.failure ? (p.sets ?? 1) : 0;
  e.durationSeconds = p.durationSeconds;
  return e;
}

function mergeInto(e: ImportedExercise, p: ParsedPrescription) {
  e.sets ??= p.sets;
  e.repMin ??= p.repMin;
  e.repMax ??= p.repMax;
  e.rir ??= p.failure ? 0 : p.rir;
  e.rpe ??= p.rpe;
  e.restSeconds ??= p.restSeconds;
  e.weightKg ??= p.weightKg;
  e.warmupSets ??= p.warmupSets;
  e.durationSeconds ??= p.durationSeconds;
  if (p.dropSets) e.dropSets = p.dropSets;
  if (p.failure) e.failureSets = p.sets ?? e.sets ?? 1;
}

export function parsePlanText(raw: string, source: ImportSource = "text"): ImportedPlan {
  const notes: string[] = [];
  if (raw.length > IMPORT_LIMITS.maxTextChars) notes.push(`Text gekürzt auf ${IMPORT_LIMITS.maxTextChars.toLocaleString("de-DE")} Zeichen.`);
  const lines = raw
    .slice(0, IMPORT_LIMITS.maxTextChars)
    .split(/\r?\n/)
    .map((l) => canonicalLine(l))
    .filter((l) => l.length > 0);

  let title: string | null = null;
  const days: ImportedDay[] = [];
  let day: ImportedDay | null = null;
  let last: ImportedExercise | null = null;
  let pending: string[] = [];
  const ignored: string[] = [];

  const newDay = (name: string | null) => {
    const clean = name ? cleanText(name.replace(/^#+\s*/, "").replace(/:$/, ""), 40) : null;
    day = { name: clean, weekday: name ? weekdayOf(name) : null, exercises: [] };
    days.push(day);
    last = null;
  };
  const addExercise = (name: string, p: ParsedPrescription) => {
    if (!day) newDay(null);
    let n = name.replace(LIST_PREFIX, "");
    let superset: string | null = null;
    const ss = n.match(SUPERSET_PREFIX);
    if (ss) {
      superset = ss[1].toUpperCase();
      n = n.slice(ss[0].length);
    }
    const e = fromParsed(n, p);
    e.supersetKey = superset;
    day!.exercises.push(e);
    last = e;
  };
  /** Gesammelte Textzeilen: Überschriften (Titel/Tag) oder Übungen ohne Angaben. */
  const flush = (asExercises: boolean, dayFollows = false) => {
    if (!pending.length) return;
    if (asExercises) {
      for (const p of pending) addExercise(p, parsePrescription(""));
    } else {
      const heads = [...pending];
      if (!title && days.length === 0 && (heads.length > 1 || dayFollows)) title = cleanText(heads.shift()!, 80);
      if (dayFollows) {
        ignored.push(...heads);
      } else {
        if (heads.length > 1) ignored.push(...heads.slice(0, -1));
        newDay(heads.at(-1)!);
      }
    }
    pending = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (NOISE.some((re) => re.test(line))) {
      ignored.push(line);
      continue;
    }
    const rest = isRestOnly(line);
    if (rest !== null) {
      if (last) (last as ImportedExercise).restSeconds ??= rest;
      continue;
    }
    const note = line.match(NOTE);
    if (note) {
      if (last) {
        const l = last as ImportedExercise;
        l.notes = cleanText(l.notes ? `${l.notes} ${note[2]}` : note[2], IMPORT_LIMITS.maxNoteChars);
      } else ignored.push(line);
      continue;
    }
    const p = parsePrescription(line);
    if (hasPrescription(p)) {
      if (p.rest) {
        flush(false);
        addExercise(p.rest, p);
      } else if (pending.length) {
        const name = pending.pop()!;
        flush(false);
        addExercise(name, p);
      } else if (last) mergeInto(last, p);
      else ignored.push(line);
      continue;
    }
    // Reine Textzeile
    if (STRONG_HEADER.test(line) && line.length <= 40) {
      if (day !== null) flush(true);
      else flush(false, true);
      newDay(line);
      continue;
    }
    pending.push(line);
  }
  // Übrige Textzeilen: Übungen ohne Angaben, wenn der Tag noch leer ist, sonst Seitenreste
  if (pending.length) {
    const d = day as ImportedDay | null;
    if (d && d.exercises.length === 0) flush(true);
    else if (!d && pending.length > 1) {
      title = cleanText(pending.shift()!, 80);
      newDay(null);
      flush(true);
    } else {
      // Nach Übungen: nur Zeilen, die nach einer bekannten Übung klingen (Seitenreste wie Nutzernamen fallen weg)
      const looksLikeExercise = pending.filter((l) => matchExercise(l).status !== "unmatched");
      ignored.push(...pending.filter((l) => !looksLikeExercise.includes(l)));
      pending = looksLikeExercise;
      flush(true);
    }
  }

  const nonEmpty = days.filter((d) => d.exercises.length > 0);
  if (nonEmpty.length < days.length) notes.push(`${days.length - nonEmpty.length} Überschrift(en) ohne Übungen ignoriert.`);
  if (ignored.length) notes.push(`Nicht als Plan erkannt und ignoriert: ${ignored.slice(0, 5).map((l) => `„${cleanText(l, 60)}“`).join(", ")}${ignored.length > 5 ? ` und ${ignored.length - 5} weitere` : ""}.`);
  return { source, name: title, days: nonEmpty, notes, unavailable: [] };
}
