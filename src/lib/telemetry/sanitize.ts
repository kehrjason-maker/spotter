/**
 * Bereinigung technischer Fehlermeldungen, bevor sie gespeichert werden (docs/MONITORING.md).
 * Ziel: Fehler wiederfinden, ohne personenbezogene oder Gesundheitsdaten zu speichern.
 */

export const TELEMETRY_KINDS = [
  "js_error",
  "unhandled_rejection",
  "render_error",
  "workout_sync_failed",
  "workout_sync_conflict",
  "workout_sync_slow",
  "food_sync_failed",
  "action_failed",
  "signup_failed",
  "feedback_failed",
] as const;
export type TelemetryKind = (typeof TELEMETRY_KINDS)[number];

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g;
const SECRET = /\b(sb_(?:secret|publishable)_[A-Za-z0-9_-]+|sk-[A-Za-z0-9_-]{10,}|AIza[0-9A-Za-z_-]{20,})\b/g;
const QUERY = /(https?:\/\/[^\s?#]+)[?#][^\s]*/g;
const LONG_NUMBER = /\b\d{5,}\b/g;

/** Entfernt E-Mail-Adressen, Tokens, Schlüssel, Query-Strings, IDs und lange Zahlen; kürzt auf 300 Zeichen. */
export function scrubMessage(raw: unknown): string {
  const text = typeof raw === "string" ? raw : raw instanceof Error ? `${raw.name}: ${raw.message}` : String(raw ?? "");
  return text
    .replace(JWT, "[token]")
    .replace(SECRET, "[key]")
    .replace(EMAIL, "[email]")
    .replace(QUERY, "$1")
    .replace(UUID, ":id")
    .replace(LONG_NUMBER, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** Pfad ohne Query/Hash; IDs werden zu „:id“, damit gleiche Seiten zusammengefasst werden. */
export function normalizeArea(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let path = raw;
  try {
    path = new URL(raw, "https://x.invalid").pathname;
  } catch {
    path = raw.split(/[?#]/)[0];
  }
  return (
    path
      .replace(UUID, ":id")
      .split("/")
      .map((seg) => (/^\d+$/.test(seg) || /^[A-Za-z0-9_-]{20,}$/.test(seg) ? ":id" : seg))
      .join("/")
      .slice(0, 120) || "/"
  );
}

/** Grobe Gerätebeschreibung („iOS Safari“, „Android Chrome“), keine Versionsnummern. */
export function coarseAgent(ua: string | null | undefined): string | null {
  if (!ua) return null;
  const os = /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Other";
  const browser = /EdgA?\//.test(ua)
    ? "Edge"
    : /Firefox\/|FxiOS/.test(ua)
      ? "Firefox"
      : /CriOS|Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Other";
  return `${os} ${browser}`;
}
