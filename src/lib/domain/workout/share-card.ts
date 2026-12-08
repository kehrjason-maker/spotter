/**
 * Inhalt des teilbaren Trainingsbilds (Story-Format 9:16). Reine Datenaufbereitung ohne Zeichnen,
 * damit das Bild dieselben Zahlen zeigt wie die Auswertung (Grundlage: `sessionFigures`).
 * Fehlende Werte (z. B. Dauer) werden weggelassen, nie als 0 dargestellt.
 */
import type { LoadMode } from "./sets";
import { formatDecimalDe, formatNumberDe } from "../../dates";
import type { SessionFigures } from "./summary";

export interface ShareCardInput {
  name: string;
  startedAt: string | null;
  /** Aktive Minuten (ohne Pausen); null, wenn unbekannt. */
  minutes: number | null;
  figures: SessionFigures;
  records: number;
  timeZone: string;
  describe: (exerciseId: string) => { name: string; mode: LoadMode };
}

export interface ShareCard {
  title: string;
  dateLabel: string | null;
  /** Hauptzahl: bewegtes Gewicht, sonst Wiederholungen, sonst gehaltene Zeit. */
  hero: { value: string; unit: string; label: string } | null;
  stats: { label: string; value: string }[];
  exercises: { name: string; detail: string }[];
  moreExercises: number;
  records: number;
  fileName: string;
}

export const SHARE_CARD_MAX_EXERCISES = 6;

export function formatDuration(minutes: number): string {
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const sets = (n: number) => `${formatNumberDe(n)} ${n === 1 ? "Satz" : "Sätze"}`;

export function buildShareCard(input: ShareCardInput): ShareCard {
  const { figures } = input;
  const done = figures.exercises.filter((e) => e.workingSets > 0);
  const totalSeconds = done.reduce((n, e) => n + e.durationSeconds, 0);

  const hero =
    figures.volumeKg > 0
      ? { value: formatNumberDe(figures.volumeKg), unit: "kg", label: "bewegtes Gewicht" }
      : figures.reps > 0
        ? { value: formatNumberDe(figures.reps), unit: "Wdh.", label: "Wiederholungen gesamt" }
        : totalSeconds > 0
          ? { value: formatNumberDe(totalSeconds), unit: "s", label: "gehalten" }
          : null;

  const stats: ShareCard["stats"] = [];
  if (input.minutes !== null) stats.push({ label: "Dauer", value: formatDuration(input.minutes) });
  stats.push({ label: figures.workingSets === 1 ? "Satz" : "Sätze", value: formatNumberDe(figures.workingSets) });
  stats.push({ label: done.length === 1 ? "Übung" : "Übungen", value: formatNumberDe(done.length) });

  const exercises = done.slice(0, SHARE_CARD_MAX_EXERCISES).map((e) => {
    const { name, mode } = input.describe(e.exerciseId);
    let best: string | null = null;
    if (mode === "time") best = e.durationSeconds ? `${formatNumberDe(e.durationSeconds)} s gesamt` : null;
    else if (e.topSet) {
      const w = e.topSet.weightKg;
      if (mode === "assisted") best = w ? `−${formatDecimalDe(w)} kg × ${e.topSet.reps}` : `${e.topSet.reps} Wdh.`;
      else best = w ? `${formatDecimalDe(w)} kg × ${e.topSet.reps}` : `${e.topSet.reps} Wdh.`;
    }
    return { name, detail: best ? `${sets(e.workingSets)} · ${best}` : sets(e.workingSets) };
  });

  const started = input.startedAt ? new Date(input.startedAt) : null;
  const dateLabel = started
    ? new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: input.timeZone }).format(started)
    : null;
  const isoDay = started ? new Intl.DateTimeFormat("en-CA", { timeZone: input.timeZone }).format(started) : "training";

  return {
    title: input.name.trim() || "Training",
    dateLabel,
    hero,
    stats,
    exercises,
    moreExercises: Math.max(0, done.length - SHARE_CARD_MAX_EXERCISES),
    records: input.records,
    fileName: `spotter-training-${isoDay}.png`,
  };
}

/**
 * Begleittext beim Teilen: ein Satz mit den Kernzahlen und der Link zur App.
 * Der Link steht im Text (nicht als eigene URL), weil manche Apps beim Teilen
 * von Bild + URL nur den Link übernehmen.
 */
export function shareCardText(card: ShareCard, appUrl: string): string {
  const facts = [card.hero ? `${card.hero.value} ${card.hero.unit} ${card.hero.label}` : null, ...card.stats.filter((s) => s.label !== "Dauer").map((s) => `${s.value} ${s.label}`)]
    .filter(Boolean)
    .join(", ");
  return `${card.title} erledigt${facts ? `: ${facts}` : ""}. Getrackt mit Spotter: ${appUrl}`;
}
