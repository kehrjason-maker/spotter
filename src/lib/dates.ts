/** Datumshilfen in der Zeitzone des Nutzers (keine UTC-Verschiebungen bei Tagesgrenzen). */

export function todayInZone(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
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

export function formatNumberDe(n: number, digits = 0): string {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
}

/** Zahl mit höchstens `maxDigits` Nachkommastellen (60 → „60", 82.5 → „82,5"). */
export function formatDecimalDe(n: number, maxDigits = 2): string {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: maxDigits }).format(n);
}
