/**
 * Mahlzeit per Sprache oder Text beschreiben: Aufbereitung der Eingabe vor der KI-Analyse.
 * Die Spracherkennung selbst übernimmt der Browser bzw. das Betriebssystem; hier kommt nur Text an.
 */

export const MEAL_TEXT_MIN = 3;
export const MEAL_TEXT_MAX = 500;

/**
 * Bereinigt eine Beschreibung: Steuerzeichen raus, Leerraum zusammenfassen, auf Höchstlänge kürzen.
 * Gibt null zurück, wenn kein verwertbarer Text übrig bleibt (zu kurz oder ohne Buchstaben).
 */
export function normalizeMealText(raw: string): string | null {
  const text = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MEAL_TEXT_MAX).trim();
  if (text.length < MEAL_TEXT_MIN || !/\p{L}/u.test(text)) return null;
  return text;
}

/**
 * Hängt neu Diktiertes an bereits vorhandenen Text an (mehrere Diktate nacheinander),
 * mit Komma als Trenner, ohne doppelte Satzzeichen.
 */
export function appendTranscript(current: string, spoken: string): string {
  const a = current.trim();
  const b = spoken.replace(/\s+/g, " ").trim();
  if (!b) return a;
  if (!a) return b.slice(0, MEAL_TEXT_MAX);
  const sep = /[,.;:!?]$/.test(a) ? " " : ", ";
  return `${a}${sep}${b}`.slice(0, MEAL_TEXT_MAX);
}
