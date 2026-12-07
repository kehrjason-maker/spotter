/**
 * Planerklärung in drei Ebenen:
 * 1. höchstens drei Kernaussagen, nur wenn sie durch den Plan belegt sind (Prioritäten, Zeitbudget, Aufbau),
 * 2. eingeordnete Hinweise (Information, Empfehlung, Warnung, nicht erfüllbar), gleichartige zusammengefasst,
 * 3. die vollständige Begründung unter „Weitere Details“.
 * Keine Zählung gewöhnlicher Planinformationen als „Hinweise“.
 */
import { GOAL_LABELS_DE, SPLIT_LABELS_DE, type Goal, type SplitType } from "./types";
import { PRIORITY_GROUP_LABELS_DE, type PriorityGroup } from "../muscles";

export type NoteKind = "info" | "recommendation" | "warning" | "unmet";

export interface PlanNote {
  kind: NoteKind;
  text: string;
}

export interface PlanExplanation {
  highlights: string[];
  notes: PlanNote[];
  details: string[];
}

export interface ExplainInput {
  source: string;
  split: string | null;
  generatorInput: Record<string, unknown> | null;
  rationale: string[];
  issues: { severity: string; code: string; message: string }[];
  /** Geschätzte Dauer je Einheit in Minuten. */
  dayMinutes: number[];
  hasPriorityExercises: boolean;
  /** Wochenfrequenz je trainiertem Muskel (aus dem Planvolumen). */
  frequencies: number[];
}

const join = (list: string[]) => (list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} und ${list.at(-1)}`);

/** Muskelname aus Meldungen wie „Für Bizeps gibt es …“ / „Bizeps wird in diesem Plan nicht trainiert.“ */
function muscleOf(message: string): string | null {
  return message.match(/^Für (.+?) gibt es/)?.[1] ?? message.match(/^(.+?) wird in diesem Plan nicht trainiert/)?.[1] ?? null;
}

function median(xs: number[]): number | null {
  const s = xs.filter((x) => x > 0).sort((a, b) => a - b);
  if (!s.length) return null;
  return s[Math.floor((s.length - 1) / 2)];
}

export function explainPlan(input: ExplainInput): PlanExplanation {
  const gi = input.generatorInput ?? {};
  const generated = input.source === "generated" && input.generatorInput !== null;
  const highlights: string[] = [];

  // 1. Prioritäten – nur, wenn der Plan tatsächlich priorisierte Übungen enthält.
  const groups = Array.isArray(gi.priorities) ? (gi.priorities as PriorityGroup[]).map((g) => PRIORITY_GROUP_LABELS_DE[g]).filter(Boolean) : [];
  if (groups.length && input.hasPriorityExercises)
    highlights.push(`${join(groups)} ${groups.length === 1 ? "wurde" : "wurden"} entsprechend deiner Prioritäten stärker berücksichtigt und ${groups.length === 1 ? "steht" : "stehen"} am Anfang der Einheiten.`);

  // 2. Zeitbudget – nur, wenn alle Einheiten hineinpassen.
  const budget = typeof gi.sessionMinutes === "number" ? gi.sessionMinutes : null;
  const minutes = input.dayMinutes.filter((m) => m > 0);
  const longest = minutes.length ? Math.max(...minutes) : null;
  if (budget && longest !== null && longest <= budget + 5) highlights.push(`Die Einheiten sind auf dein Zeitbudget von ${budget} Minuten abgestimmt (geschätzt bis ${longest} Minuten inklusive Aufwärmen).`);

  // 3. Aufbau und Ziel
  const goal = typeof gi.primaryGoal === "string" ? GOAL_LABELS_DE[gi.primaryGoal as Goal] : null;
  const freq = median(input.frequencies);
  const split = input.split && input.split !== "custom" ? SPLIT_LABELS_DE[input.split as SplitType] : null;
  if (generated && split)
    highlights.push(`${split}${goal ? ` für ${goal}` : ""}${freq ? `: die meisten Muskelgruppen ${freq}× pro Woche` : ""}.`);
  else if (!generated) highlights.push(input.source === "imported" || input.source === "shared" ? "Übungen, Sätze und Wiederholungen stammen aus dem importierten Plan." : "Übungen, Sätze und Wiederholungen hast du selbst festgelegt.");

  // Hinweise einordnen und gleichartige zusammenfassen.
  const notes: PlanNote[] = [];
  const byCode = new Map<string, string[]>();
  for (const i of input.issues) byCode.set(i.code, [...(byCode.get(i.code) ?? []), i.message]);
  const take = (code: string) => {
    const v = byCode.get(code) ?? [];
    byCode.delete(code);
    return v;
  };

  const noExercise = take("no_exercise_for_muscle").map(muscleOf).filter((m): m is string => Boolean(m));
  if (noExercise.length) notes.push({ kind: "unmet", text: `Für ${join(noExercise)} gibt es mit deinem Equipment und deinen Ausschlüssen keine passende Übung.` });
  const unresolved = take("unresolved_exercise");
  if (unresolved.length) notes.push({ kind: "unmet", text: unresolved.length === 1 ? unresolved[0] : `${unresolved.length} Übungen konnten nicht zugeordnet werden.` });

  const untrained = take("muscle_untrained").map(muscleOf).filter((m): m is string => Boolean(m) && !noExercise.includes(m as string));
  if (untrained.length)
    notes.push(
      generated
        ? { kind: "warning", text: `Ohne direktes Training: ${join(untrained)}.` }
        : { kind: "info", text: `Ohne Übung in diesem Plan: ${join(untrained)}. Das kann bei einem Schwerpunkt gewollt sein.` },
    );

  const over = take("over_time_budget");
  if (over.length) notes.push({ kind: "recommendation", text: over.length === 1 ? `${over[0]} Kürzen oder Sätze verschieben hilft.` : `${over.length} Einheiten dauern länger als dein Zeitbudget. Kürzen oder Sätze verschieben hilft.` });

  const equipment = take("missing_equipment");
  if (equipment.length) notes.push({ kind: "warning", text: equipment.length === 1 ? equipment[0] : `${equipment.length} Übungen benötigen Equipment, das du nicht angegeben hast.` });
  const excluded = take("excluded_exercise");
  if (excluded.length) notes.push({ kind: "warning", text: excluded.length === 1 ? excluded[0] : `${excluded.length} Übungen hattest du ausgeschlossen.` });
  for (const m of take("limitation_conflict")) notes.push({ kind: "warning", text: m });

  for (const code of ["limited_by_time", "volume_reduced_for_time"]) for (const m of take(code)) notes.push({ kind: "info", text: m });
  // Alles Übrige (z. B. Validierungsfehler aus älteren Plänen) als Warnung, gleichartige zusammengefasst.
  for (const [, msgs] of byCode) notes.push({ kind: "warning", text: msgs.length === 1 ? msgs[0] : `${msgs[0]} (und ${msgs.length - 1} weitere)` });

  const order: Record<NoteKind, number> = { unmet: 0, warning: 1, recommendation: 2, info: 3 };
  notes.sort((a, b) => order[a.kind] - order[b.kind]);

  return { highlights: highlights.slice(0, 3), notes, details: input.rationale };
}

export const NOTE_LABELS_DE: Record<NoteKind, string> = {
  info: "Information",
  recommendation: "Empfehlung",
  warning: "Warnung",
  unmet: "Nicht erfüllbar",
};
