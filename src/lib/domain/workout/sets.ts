import { formatDecimalDe } from "../../dates";

/**
 * Satztypen und ihre Wirkung (eine Quelle für Training, Auswertung, Verlauf und Statistik):
 *
 * | Typ      | Volumen/Status | Rekorde | Progressionsgrundlage |
 * |----------|----------------|---------|-----------------------|
 * | warmup   | nein           | nein    | nein                  |
 * | working  | ja             | ja      | ja                    |
 * | top      | ja             | ja      | ja (Top-Set)          |
 * | backoff  | ja             | ja      | nein (bewusst leichter) |
 * | drop     | ja             | nein    | nein (vorermüdet)     |
 */
export const SET_TYPES = ["working", "warmup", "top", "backoff", "drop"] as const;
export type SetType = (typeof SET_TYPES)[number];

export const SET_TYPE_INFO: Record<SetType, { short: string; name: string; hint: string }> = {
  working: { short: "", name: "Arbeitssatz", hint: "Zählt für Volumen, Rekorde und Progression." },
  warmup: { short: "A", name: "Aufwärmsatz", hint: "Zählt nicht für Volumen, Rekorde oder Progression." },
  top: { short: "T", name: "Top-Satz", hint: "Schwerster Satz des Tages; Grundlage der Progression." },
  backoff: { short: "B", name: "Back-off-Satz", hint: "Leichter nach dem Top-Satz; zählt für Volumen, nicht als Progressionsgrundlage." },
  drop: { short: "D", name: "Drop-Satz", hint: "Direkt nach einem Satz mit weniger Gewicht; zählt für Volumen, nicht für Rekorde." },
};

/** Nummerierte Sätze (alles außer Aufwärm- und Drop-Sätzen) – für „Vorher“ und Vorbelegung. */
export function isNumberedSet(type: string): boolean {
  return type === "working" || type === "top" || type === "backoff";
}

/** Darf ein Satz einen persönlichen Rekord setzen? Drop-Sätze sind vorermüdet, Aufwärmsätze nie. */
export function countsForRecords(type: string | undefined): boolean {
  return type === undefined || isNumberedSet(type);
}

/** Grundlage der Progression: Arbeits- und Top-Sätze, keine Back-off-, Drop- oder Aufwärmsätze. */
export function countsForProgression(type: string | undefined): boolean {
  return type === undefined || type === "working" || type === "top";
}

/**
 * Einheitliche Definition eines erledigten Arbeitssatzes für Trainingsmodus, Auswertung,
 * Zusammenfassung und Verlauf: kein Aufwärmsatz, abgehakt und mit Wiederholungen
 * oder (bei Halteübungen) mit einer Dauer.
 */
export interface DoneCheckSet {
  type: string;
  reps: number | null;
  durationSeconds?: number | null;
  completedAt: string | null;
}

export function isDoneWorkingSet(s: DoneCheckSet): boolean {
  return s.type !== "warmup" && s.completedAt !== null && ((s.reps ?? 0) > 0 || (s.durationSeconds ?? 0) > 0);
}

export type LoadMode = "load" | "assisted" | "time";

/**
 * Kurzdarstellung eines Satzes, je nach Erfassungsart:
 * Last „80×8“, Körpergewicht „8 Wdh.“, Unterstützung „−20 kg×8“, Halteübung „45 s“ bzw. „10 kg · 45 s“.
 */
export function describeSet(s: { weightKg: number | null; reps: number | null; durationSeconds?: number | null }, mode: LoadMode): string {
  if (mode === "time") {
    const dur = s.durationSeconds ? `${s.durationSeconds} s` : "–";
    return s.weightKg ? `${formatDecimalDe(s.weightKg)} kg · ${dur}` : dur;
  }
  const reps = s.reps ?? 0;
  if (mode === "assisted") return s.weightKg ? `−${formatDecimalDe(s.weightKg)} kg×${reps}` : `${reps} Wdh.`;
  return s.weightKg ? `${formatDecimalDe(s.weightKg)}×${reps}` : `${reps} Wdh.`;
}
