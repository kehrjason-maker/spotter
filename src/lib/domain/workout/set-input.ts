/**
 * Prüfung der Satzeingaben (Gewicht, Wiederholungen, Dauer, RIR/RPE).
 *
 * Grundsatz: ungültige Eingaben werden nie still korrigiert (kein Runden, kein Begrenzen,
 * kein Zurückfallen auf den vorherigen Wert). Sie werden am Feld gemeldet, und der Satz lässt
 * sich erst nach der Korrektur abhaken. Die Grenzen entsprechen den Prüfungen der Datenbank
 * (`workout_sets`) und der Server-Validierung (`src/lib/validation/workout.ts`).
 */

export type SetInputField = "weightKg" | "reps" | "durationSeconds" | "rir" | "rpe";

interface FieldRule {
  min: number;
  max: number;
  /** Erlaubte Schrittweite (1 = nur ganze Zahlen, 0.5 = halbe Schritte, 0.01 = zwei Nachkommastellen). */
  step: number;
}

export const SET_INPUT_RULES: Record<SetInputField, FieldRule> = {
  weightKg: { min: 0, max: 1000, step: 0.01 },
  reps: { min: 0, max: 200, step: 1 },
  durationSeconds: { min: 0, max: 3600, step: 1 },
  rir: { min: 0, max: 10, step: 0.5 },
  rpe: { min: 0, max: 10, step: 0.5 },
};

const FIELD_NAME: Record<SetInputField, string> = {
  weightKg: "Gewicht",
  reps: "Wiederholungen",
  durationSeconds: "Dauer",
  rir: "RIR",
  rpe: "RPE",
};

const UNIT: Partial<Record<SetInputField, string>> = { weightKg: " kg", durationSeconds: " s" };

export type SetInputCheck = { ok: true; value: number | null } | { ok: false; error: string };

const fmt = (n: number) => String(n).replace(".", ",");

function onStep(v: number, step: number): boolean {
  const scaled = v / step;
  return Math.abs(scaled - Math.round(scaled)) < 1e-9;
}

/** Prüft einen bereits als Zahl vorliegenden Wert. Liefert die Fehlermeldung oder null. */
export function setValueError(field: SetInputField, value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const rule = SET_INPUT_RULES[field];
  const name = FIELD_NAME[field];
  if (!Number.isFinite(value)) return `${name}: bitte eine Zahl eingeben.`;
  if (value < 0) return `${name}: kein negativer Wert möglich.`;
  if (value < rule.min || value > rule.max) {
    return `${name}: erlaubt sind ${fmt(rule.min)} bis ${fmt(rule.max)}${UNIT[field] ?? ""}.`;
  }
  if (!onStep(value, rule.step)) {
    if (rule.step === 1) return `${name}: nur ganze Zahlen.`;
    if (rule.step === 0.5) return `${name}: nur ganze oder halbe Werte (z. B. 2,5).`;
    return `${name}: höchstens zwei Nachkommastellen.`;
  }
  return null;
}

export function isValidSetValue(field: SetInputField, value: number | null | undefined): boolean {
  return setValueError(field, value) === null;
}

/**
 * Prüft eine Texteingabe (deutsches Komma oder Punkt). Leere Eingabe ist gültig (= keine Angabe).
 * Ungültige Eingaben liefern eine Meldung statt eines korrigierten Werts.
 */
export function checkSetInput(field: SetInputField, raw: string): SetInputCheck {
  const t = raw.trim().replace(/\s+/g, "").replace("−", "-").replace(",", ".");
  if (t === "") return { ok: true, value: null };
  if (!/^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(t)) return { ok: false, error: `${FIELD_NAME[field]}: bitte eine Zahl eingeben.` };
  const value = Number(t);
  const error = setValueError(field, value);
  return error ? { ok: false, error } : { ok: true, value };
}

/** Felder eines gespeicherten Satzes, deren Werte außerhalb der Regeln liegen. */
export function invalidSetFields(set: { weightKg: number | null; reps: number | null; rir: number | null; durationSeconds?: number | null }): SetInputField[] {
  const out: SetInputField[] = [];
  if (!isValidSetValue("weightKg", set.weightKg)) out.push("weightKg");
  if (!isValidSetValue("reps", set.reps)) out.push("reps");
  if (!isValidSetValue("durationSeconds", set.durationSeconds)) out.push("durationSeconds");
  if (!isValidSetValue("rir", set.rir)) out.push("rir");
  return out;
}
