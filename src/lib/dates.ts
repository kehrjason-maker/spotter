/** Datumshilfen in der Zeitzone des Nutzers (keine UTC-Verschiebungen bei Tagesgrenzen). */

export function todayInZone(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Abstand der Ortszeit zu UTC in Minuten zu einem Zeitpunkt (z. B. +60 für Berlin im Winter). */
function zoneOffsetMinutes(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const local = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((local - at) / 60000);
}

/**
 * Beginn eines Kalendertags in der Zeitzone des Nutzers als UTC-Zeitpunkt (ISO).
 * Damit fällt ein Training um 0:30 Uhr am Montag in die neue Woche, nicht in die alte.
 */
export function startOfDayInZone(isoDate: string, timeZone: string): string {
  const guess = Date.parse(`${isoDate}T00:00:00Z`);
  let utc = guess - zoneOffsetMinutes(guess, timeZone) * 60000;
  // Zweiter Durchgang für Tage mit Zeitumstellung.
  utc = guess - zoneOffsetMinutes(utc, timeZone) * 60000;
  return new Date(utc).toISOString();
}

/** 0 = Montag … 6 = Sonntag */
export function weekdayInZone(timeZone: string, now: Date = new Date()): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now);
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(name);
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Montag der Woche, in der das Datum liegt. */
export function weekStart(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7;
  return addDays(isoDate, -wd);
}

export const WEEKDAY_SHORT_DE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
export const WEEKDAY_LONG_DE = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

export function formatDateDe(isoDate: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }): string {
  return new Intl.DateTimeFormat("de-DE", { ...opts, timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00Z`));
}

/** Datumszeile über der Tab-Überschrift, z. B. „Sonntag, 13. Dezember“. */
export function tabDate(isoDate: string): string {
  return formatDateDe(isoDate, { weekday: "long", day: "numeric", month: "long" });
}

export function formatNumberDe(n: number, digits = 0): string {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
}

/** Zahl mit höchstens `maxDigits` Nachkommastellen (60 → „60", 82.5 → „82,5"). */
export function formatDecimalDe(n: number, maxDigits = 2): string {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: maxDigits }).format(n);
}

/** Zahl mit passendem Substantiv: „1 Eintrag“, „3 Einträge“. */
export function countDe(n: number, one: string, many: string): string {
  return `${formatNumberDe(n)} ${n === 1 ? one : many}`;
}

export function hourInZone(timeZone: string, now = new Date()): number {
  const parts = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", hourCycle: "h23", timeZone }).formatToParts(now);
  return Number(parts.find(part => part.type === "hour")?.value);
}
