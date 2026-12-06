/**
 * Regelbasierte, datengestützte Hinweise für die Startseite.
 * Jeder Hinweis nennt die Daten, auf denen er beruht. Keine KI, keine erfundenen Erfolge.
 */
import { weeklyTrendChange, weightTrend } from "./nutrition/adaptive";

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
  if (span < 14 || logs.length < 6) {
    const left = Math.max(0, 14 - span);
    return {
      id: "collecting",
      text: left > 0
        ? `Noch etwa ${left} Tage, dann kann Spotter deinen Gewichtstrend verlässlich bewerten.`
        : "Noch ein paar Gewichtseinträge, dann kann Spotter deinen Trend verlässlich bewerten.",
      basis: `${logs.length} Einträge über ${span + 1} Tage.`,
    };
  }
  const trend = weightTrend(logs);
  const change = weeklyTrendChange(trend, 14);
  if (change === null) return { id: "collecting", text: "Noch zu wenige Daten für eine Trendbewertung.", basis: `${logs.length} Einträge.` };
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

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
