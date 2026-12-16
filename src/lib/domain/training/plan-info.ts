/**
 * Kennzeichnung gespeicherter Trainingspläne: sprechende Standardnamen, kompakte Eckdaten
 * und eindeutige Unterscheidung bei gleichen Namen. Reine Funktionen, ohne Datenbank.
 */
import { GOAL_LABELS_DE, SPLIT_LABELS_DE, type Goal, type SplitType } from "./types";
import { MUSCLE_LABELS_DE, PRIORITY_GROUP_LABELS_DE, type Muscle, type PriorityGroup } from "../muscles";
import { planMinutesText, type DaySummary } from "./summary";

/** Standardname eines generierten Plans aus seiner tatsächlichen Struktur, z. B. „Oberkörper / Unterkörper · 4 Tage“. */
export function generatedPlanName(split: SplitType, daysPerWeek: number): string {
  const label = SPLIT_LABELS_DE[split] ?? "Trainingsplan";
  return `${label} · ${daysPerWeek} ${daysPerWeek === 1 ? "Tag" : "Tage"}`.slice(0, 80);
}

/** Entfernt angehängte „(angepasst)“-Zusätze früherer Versionen („Plan (angepasst) (angepasst)“ → „Plan“). */
export function cleanPlanName(name: string): string {
  const cleaned = name.replace(/(\s*\(angepasst\))+\s*$/i, "").trim();
  return cleaned || name.trim();
}

/** Name einer Kopie, der noch nicht vergeben ist: „X (Kopie)“, „X (Kopie 2)“ … */
export function copyName(name: string, existing: string[]): string {
  const base = cleanPlanName(name).replace(/\s*\(Kopie(?: \d+)?\)$/, "");
  const taken = new Set(existing.map((n) => n.trim().toLowerCase()));
  for (let i = 1; i < 100; i++) {
    const suffix = i === 1 ? " (Kopie)" : ` (Kopie ${i})`;
    const candidate = `${base.slice(0, 80 - suffix.length)}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${base.slice(0, 70)} (Kopie)`;
}

export interface PlanFactsInput {
  split: string | null;
  generatorInput: Record<string, unknown> | null;
  days: { name: string; weekday: number | null; exercises: { is_priority: boolean; target_muscle: string | null }[] }[];
  summaries: DaySummary[];
}

export interface PlanFacts {
  goal: string | null;
  /** Aufteilung; bei eigenen/importierten Plänen die Tagesnamen. */
  structure: string;
  daysPerWeek: number;
  minutes: string | null;
  priorities: string[];
}

export function planFacts(p: PlanFactsInput): PlanFacts {
  const gi = p.generatorInput ?? {};
  const goal = typeof gi.primaryGoal === "string" ? (GOAL_LABELS_DE[gi.primaryGoal as Goal] ?? null) : null;
  const split = p.split && p.split !== "custom" ? SPLIT_LABELS_DE[p.split as SplitType] : null;
  const dayNames = [...new Set(p.days.map((d) => d.name.trim()).filter(Boolean))];
  const structure = split ?? (dayNames.length ? dayNames.join(" · ") : "Eigener Plan");
  const groups = Array.isArray(gi.priorities) ? (gi.priorities as PriorityGroup[]).map((g) => PRIORITY_GROUP_LABELS_DE[g]).filter(Boolean) : [];
  const muscles = groups.length
    ? groups
    : [...new Set(p.days.flatMap((d) => d.exercises.filter((e) => e.is_priority && e.target_muscle).map((e) => MUSCLE_LABELS_DE[e.target_muscle as Muscle] ?? "")))].filter(Boolean);
  return { goal, structure, daysPerWeek: p.days.length, minutes: planMinutesText(p.summaries), priorities: muscles.slice(0, 4) };
}

/** „Muskelaufbau · 4 Tage/Woche · 50–65 min“ */
export function planFactsLine(f: PlanFacts): string {
  return [f.goal, `${f.daysPerWeek} ${f.daysPerWeek === 1 ? "Tag" : "Tage"}/Woche`, f.minutes].filter(Boolean).join(" · ");
}

/**
 * Pläne mit gleichem Namen unterscheidbar machen: Zusatz mit Erstellungsdatum,
 * bei gleichem Tag mit Uhrzeit. Gibt je Plan-ID den Zusatz oder null zurück.
 */
export function disambiguate(plans: { id: string; name: string; createdAt: string }[], timeZone: string): Map<string, string | null> {
  const byName = new Map<string, typeof plans>();
  for (const p of plans) {
    const key = p.name.trim().toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), p]);
  }
  const day = (iso: string) => new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(new Date(iso));
  const time = (iso: string) => new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso));
  const out = new Map<string, string | null>();
  for (const group of byName.values()) {
    if (group.length === 1) {
      out.set(group[0].id, null);
      continue;
    }
    const days = group.map((p) => day(p.createdAt));
    for (const p of group) {
      const d = day(p.createdAt);
      const sameDay = days.filter((x) => x === d).length > 1;
      out.set(p.id, sameDay ? `vom ${d}, ${time(p.createdAt)} Uhr` : `vom ${d}`);
    }
  }
  return out;
}

/**
 * Laufende Trainingswoche eines Plans (Montag bis Sonntag), ab 1. Grundlage ist der Tag, an dem
 * der Plan angelegt wurde; Bearbeitungen (neue Versionen) setzen die Zählung nicht zurück.
 */
export function planWeek(planStartedOn: string, today: string): number {
  const toMonday = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.getTime();
  };
  const weeks = Math.floor((toMonday(today) - toMonday(planStartedOn)) / (7 * 86400000));
  return Math.max(1, weeks + 1);
}
