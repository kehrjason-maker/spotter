/**
 * Regelbasierte, datengestützte Hinweise für die Startseite.
 * Jeder Hinweis nennt die Daten, auf denen er beruht. Keine KI, keine erfundenen Erfolge.
 */
import { weeklyTrendChange, weightTrend } from "./nutrition/adaptive";

/** Spotters eigene Regel für die Trendbewertung (siehe weeklyTrendChange). */
const TREND_WINDOW_DAYS = 14;
const MIN_TREND_ENTRIES = 6;

export interface Insight {
  id: string;
  text: string;
  basis: string;
}

export function weightInsight(
  logs: { date: string; weightKg: number }[],
  plannedWeeklyChangeKg: number | null,
  today: string,
): Insight {
  const recent = logs.filter((l) => daysBetween(l.date, today) <= 7);
  if (logs.length === 0 || recent.length === 0) {
    return {
      id: "log_weight",
      text: "Trag dein Gewicht mehrmals pro Woche morgens ein. Spotter wertet den geglätteten Trend aus, nicht einzelne Tage.",
      basis: logs.length === 0 ? "Noch keine Gewichtseinträge." : "Kein Eintrag in den letzten 7 Tagen.",
    };
  }
  const first = logs[0].date;
  const span = daysBetween(first, today);
  if (span < TREND_WINDOW_DAYS || logs.length < MIN_TREND_ENTRIES) {
    // Ehrlich benennen, was fehlt: Spotters Trendbewertung nutzt ein festes 14-Tage-Fenster mit mindestens 6 Messungen.
    const missing = [
      span < TREND_WINDOW_DAYS ? `Messungen über ${TREND_WINDOW_DAYS} Tage` : null,
      logs.length < MIN_TREND_ENTRIES ? `mindestens ${MIN_TREND_ENTRIES} Messungen` : null,
    ].filter(Boolean);
    return {
      id: "collecting",
      text: `Für eine Trendbewertung fehlen noch Messungen. Spotter braucht dafür ${missing.join(" und ")}.`,
      basis: span === 0 ? `${countDe(logs.length, "Messung", "Messungen")} bisher.` : `${countDe(logs.length, "Messung", "Messungen")} über ${span + 1} Tage.`,
    };
  }
  const trend = weightTrend(logs);
  const change = weeklyTrendChange(trend, 14);
  if (change === null) return { id: "collecting", text: "Noch zu wenige Daten für eine Trendbewertung.", basis: `${countDe(logs.length, "Messung", "Messungen")}.` };
  const fmt = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2).replace(".", ",")} kg`;
  if (plannedWeeklyChangeKg === null) {
    return { id: "trend", text: `Dein Gewichtstrend liegt bei ${fmt(change)} pro Woche.`, basis: "Geglätteter Trend der letzten 14 Tage." };
  }
  const diff = change - plannedWeeklyChangeKg;
  if (Math.abs(diff) <= 0.15) {
    return { id: "on_track", text: `Dein Trend (${fmt(change)} pro Woche) passt zu deinem Ziel (${fmt(plannedWeeklyChangeKg)}). Weiter so beibehalten.`, basis: "Geglätteter Trend der letzten 14 Tage." };
  }
  const faster = Math.abs(change) > Math.abs(plannedWeeklyChangeKg) && Math.sign(change) === Math.sign(plannedWeeklyChangeKg || change);
  return {
    id: "off_track",
    text: `Dein Gewicht verändert sich ${faster ? "schneller" : "langsamer"} als geplant (${fmt(change)} statt ${fmt(plannedWeeklyChangeKg)} pro Woche). Beobachte den Trend weiter – eine Anpassung des Kalorienziels schlägt Spotter erst mit vollständigen Ernährungsdaten vor.`,
    basis: "Geglätteter Trend der letzten 14 Tage.",
  };
}

function countDe(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
