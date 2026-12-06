/**
 * Optionale Anpassung eines importierten Plans mit den Regeln der Training Engine.
 *
 * Erzeugt nur Vorschläge mit Begründung. Nichts wird ohne Bestätigung übernommen;
 * „Originalgetreu übernehmen“ ändert gar nichts. Grundlagen: docs/knowledge/training.md.
 */
import { getExercise } from "../exercises/catalog";
import { estimateDayMinutes, estimateExerciseMinutes, deriveStyle } from "../training/generator";
import { MUSCLE_LABELS_DE, PLANNED_MUSCLES, PRIORITY_GROUP_MUSCLES, PRIORITY_GROUP_LABELS_DE, type Muscle, type PriorityGroup } from "../muscles";
import type { Experience, Goal } from "../training/types";
import { computeVolume, weeklyVolumeTargets } from "../training/volume";
import type { DraftDay, DraftExercise } from "./draft";
import { draftToManualDays } from "./draft";
import { buildManualPlan } from "../training/manual";

export const OPTIMIZE_MODES = ["original", "analyze", "science", "goals", "time", "priorities"] as const;
export type OptimizeMode = (typeof OPTIMIZE_MODES)[number];

export const OPTIMIZE_LABELS_DE: Record<OptimizeMode, { title: string; text: string }> = {
  original: { title: "Originalgetreu übernehmen", text: "Keine Änderungen durch Spotter." },
  analyze: { title: "Durch Spotter analysieren", text: "Volumen, Frequenz und Auffälligkeiten anzeigen, ohne etwas zu ändern." },
  science: { title: "Wissenschaftlich optimieren", text: "Volumen, Nähe zum Versagen und Pausen nach Studienlage vorschlagen." },
  goals: { title: "An meine Trainingsziele anpassen", text: "Wiederholungsbereiche und Pausen passend zu deinem Ziel." },
  time: { title: "An meine Trainingszeit anpassen", text: "Einheiten auf deine verfügbare Zeit kürzen." },
  priorities: { title: "Muskelprioritäten stärker berücksichtigen", text: "Mehr Volumen für deine priorisierten Muskelgruppen." },
};

export interface OptimizeProfile {
  experience: Experience;
  primaryGoal: Goal;
  secondaryGoal?: Goal | null;
  sessionMinutes: number;
  priorities: PriorityGroup[];
}

export type ChangeField = "sets" | "repRange" | "targetRir" | "restSeconds";

export interface Proposal {
  id: string;
  dayKey: string;
  exerciseKey: string;
  field: ChangeField;
  from: string;
  to: string;
  /** Neue Werte, die beim Übernehmen gesetzt werden. */
  patch: Partial<Pick<DraftExercise, "sets" | "repMin" | "repMax" | "targetRir" | "restSeconds">>;
  reason: string;
}

export interface Finding {
  tone: "info" | "warning";
  text: string;
}

export interface OptimizeResult {
  proposals: Proposal[];
  findings: Finding[];
}

const SRC = {
  volume: "Schoenfeld et al. 2017 (Dosis-Wirkung Wochenvolumen)",
  frequency: "Schoenfeld et al. 2016 (Trainingsfrequenz)",
  failure: "Refalo et al. 2023 (Nähe zum Muskelversagen)",
  rest: "Singer et al. 2024 (Satzpausen)",
};

function fmt(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
}

type Ex = DraftExercise & { exerciseId: string };
function activeDays(days: DraftDay[]) {
  return days.map((d) => ({ ...d, exercises: d.exercises.filter((e): e is Ex => !e.removed && !!e.exerciseId) }));
}

function volumeOf(days: DraftDay[]) {
  const plan = buildManualPlan(draftToManualDays({ days }), { equipment: [], sessionMinutes: 999, limitations: [], excludedExerciseIds: [], priorities: [] });
  return computeVolume(plan.days);
}

export function optimizePlan(daysIn: DraftDay[], mode: OptimizeMode, profile: OptimizeProfile): OptimizeResult {
  const days = activeDays(daysIn);
  const proposals: Proposal[] = [];
  const findings: Finding[] = [];
  if (mode === "original") return { proposals, findings };

  const style = deriveStyle(profile);
  const priorityMuscles = new Set<Muscle>(profile.priorities.flatMap((g) => PRIORITY_GROUP_MUSCLES[g]));
  const targets = weeklyVolumeTargets({ experience: profile.experience, style, priorityMuscles });
  const volume = volumeOf(daysIn);
  const add = (p: Omit<Proposal, "id">) => {
    if (proposals.some((x) => x.exerciseKey === p.exerciseKey && x.field === p.field)) return;
    proposals.push({ ...p, id: `${p.exerciseKey}:${p.field}` });
  };

  // Analyse (immer Teil der Ergebnisse)
  for (const v of volume) {
    if (!PLANNED_MUSCLES.includes(v.muscle)) continue;
    const t = targets[v.muscle];
    if (v.effectiveSets === 0) findings.push({ tone: "warning", text: `${MUSCLE_LABELS_DE[v.muscle]} wird nicht trainiert.` });
    else if (v.effectiveSets < t * 0.6)
      findings.push({ tone: "warning", text: `${MUSCLE_LABELS_DE[v.muscle]}: ${fmt(v.effectiveSets)} effektive Sätze/Woche, Richtwert für dich ca. ${t}.` });
    else if (v.effectiveSets > t * 1.6 && v.effectiveSets > 12)
      findings.push({ tone: "info", text: `${MUSCLE_LABELS_DE[v.muscle]}: ${fmt(v.effectiveSets)} effektive Sätze/Woche, deutlich über dem Richtwert (${t}).` });
    if (v.effectiveSets >= 6 && v.frequency === 1)
      findings.push({ tone: "info", text: `${MUSCLE_LABELS_DE[v.muscle]} wird nur an einem Tag trainiert; 2× pro Woche verteilt ist bei gleichem Volumen mindestens gleichwertig (${SRC.frequency}).` });
  }
  for (const d of days) {
    const minutes = estimateDayMinutes(d.exercises.map((e) => ({ estimatedMinutes: estimateExerciseMinutes(getExercise(e.exerciseId)!, { ...e, targetRir: e.targetRir ?? 2 }) })));
    if (minutes > profile.sessionMinutes + 3) findings.push({ tone: "info", text: `${d.name}: geschätzt ${minutes} min (deine Angabe: ${profile.sessionMinutes} min).` });
  }
  if (mode === "analyze") return { proposals, findings };

  /** Übung mit dem Muskel als Hauptziel, die am wenigsten Sätze hat. */
  const bestFor = (m: Muscle, pick: "fewest" | "most") => {
    const list = days.flatMap((d) => d.exercises.map((e) => ({ d, e }))).filter(({ e }) => getExercise(e.exerciseId)?.primary[0] === m);
    list.sort((a, b) => (pick === "fewest" ? a.e.sets - b.e.sets : b.e.sets - a.e.sets));
    return list[0];
  };

  if (mode === "science" || mode === "priorities") {
    for (const v of volume) {
      if (!PLANNED_MUSCLES.includes(v.muscle)) continue;
      const isPrio = priorityMuscles.has(v.muscle);
      if (mode === "priorities" && !isPrio) continue;
      const t = targets[v.muscle];
      const threshold = mode === "priorities" ? 0.9 : 0.6;
      if (v.effectiveSets > 0 && v.effectiveSets < t * threshold) {
        const hit = bestFor(v.muscle, "fewest");
        if (!hit) continue;
        const missing = Math.ceil(t * (mode === "priorities" ? 1 : 0.8) - v.effectiveSets);
        const to = Math.min(hit.e.sets + Math.max(1, Math.min(2, missing)), 5);
        if (to > hit.e.sets)
          add({
            dayKey: hit.d.key,
            exerciseKey: hit.e.key,
            field: "sets",
            from: `${hit.e.sets} Sätze`,
            to: `${to} Sätze`,
            patch: { sets: to },
            reason: `${MUSCLE_LABELS_DE[v.muscle]}${isPrio ? " (Priorität)" : ""} kommt auf ${fmt(v.effectiveSets)} effektive Sätze pro Woche, Richtwert für dein Profil ca. ${t}. Mehr Wochenvolumen führt bis zu einem Punkt zu mehr Muskelaufbau (${SRC.volume}).`,
          });
      }
      if (mode === "science" && v.effectiveSets > t * 1.6 && v.effectiveSets > 14) {
        const hit = bestFor(v.muscle, "most");
        if (hit && hit.e.sets > 2)
          add({
            dayKey: hit.d.key,
            exerciseKey: hit.e.key,
            field: "sets",
            from: `${hit.e.sets} Sätze`,
            to: `${hit.e.sets - 1} Sätze`,
            patch: { sets: hit.e.sets - 1 },
            reason: `${MUSCLE_LABELS_DE[v.muscle]} liegt mit ${fmt(v.effectiveSets)} effektiven Sätzen deutlich über dem Richtwert (${t}); zusätzliche Sätze bringen dort wenig und kosten Erholung.`,
          });
      }
    }
    if (mode === "priorities" && priorityMuscles.size === 0)
      findings.push({ tone: "info", text: "Du hast keine Muskelprioritäten festgelegt (Profil → Trainingsangaben)." });
    else if (mode === "priorities")
      findings.push({ tone: "info", text: `Deine Prioritäten: ${profile.priorities.map((p) => PRIORITY_GROUP_LABELS_DE[p]).join(", ")}.` });
  }

  if (mode === "science") {
    for (const d of days)
      for (const e of d.exercises) {
        const ex = getExercise(e.exerciseId)!;
        const compound = ex.mechanics === "compound";
        if (e.targetRir === null) {
          const to = profile.experience === "beginner" ? 2 : compound && ["squat", "hinge"].includes(ex.pattern) ? 2 : 1;
          add({
            dayKey: d.key,
            exerciseKey: e.key,
            field: "targetRir",
            from: "unbekannt",
            to: `RIR ${to}`,
            patch: { targetRir: to },
            reason: `Die Quelle enthielt keine Anstrengungsvorgabe. Sätze nah am Versagen (1–2 Wiederholungen Reserve) bringen fast den vollen Muskelaufbau-Reiz bei weniger Ermüdung (${SRC.failure}).`,
          });
        } else if (e.targetRir === 0 && compound) {
          add({
            dayKey: d.key,
            exerciseKey: e.key,
            field: "targetRir",
            from: "RIR 0",
            to: "RIR 1",
            patch: { targetRir: 1 },
            reason: `Bei Grundübungen ist Training bis zum Versagen für Muskelaufbau nicht nötig und erhöht Ermüdung und Verletzungsrisiko (${SRC.failure}).`,
          });
        }
        if (compound && e.restSeconds < 90) {
          add({
            dayKey: d.key,
            exerciseKey: e.key,
            field: "restSeconds",
            from: `${e.restSeconds} s`,
            to: "120 s",
            patch: { restSeconds: 120 },
            reason: `Bei Grundübungen erhalten längere Pausen (über 60–90 s) die Leistung in den Folgesätzen; das zeigt einen kleinen Vorteil für Muskelaufbau (${SRC.rest}).`,
          });
        }
      }
  }

  if (mode === "goals") {
    const goal = profile.primaryGoal;
    for (const d of days)
      for (const e of d.exercises) {
        const ex = getExercise(e.exerciseId)!;
        if ((goal === "strength" || style === "strength") && ex.strengthMain && e.repMin > 6) {
          add({
            dayKey: d.key,
            exerciseKey: e.key,
            field: "repRange",
            from: `${e.repMin}–${e.repMax} Wdh.`,
            to: "3–6 Wdh.",
            patch: { repMin: 3, repMax: 6 },
            reason: "Dein Ziel ist Kraftsteigerung: Hauptübungen im niedrigen Wiederholungsbereich trainieren die Maximalkraft gezielter.",
          });
          if (e.restSeconds < 180)
            add({
              dayKey: d.key,
              exerciseKey: e.key,
              field: "restSeconds",
              from: `${e.restSeconds} s`,
              to: "180 s",
              patch: { restSeconds: 180 },
              reason: `Schwere Sätze brauchen längere Pausen, damit die Leistung erhalten bleibt (${SRC.rest}).`,
            });
        } else if (["muscle_gain", "recomposition", "fat_loss"].includes(goal) && e.repMax <= 5 && !ex.repOverride) {
          add({
            dayKey: d.key,
            exerciseKey: e.key,
            field: "repRange",
            from: `${e.repMin}–${e.repMax} Wdh.`,
            to: "6–10 Wdh.",
            patch: { repMin: 6, repMax: 10 },
            reason: "Für Muskelaufbau bzw. Muskelerhalt sind mittlere Wiederholungsbereiche gelenkschonender und erreichen bei gleicher Anstrengung ähnliche Reize.",
          });
        }
      }
    if (!proposals.length) findings.push({ tone: "info", text: "Wiederholungsbereiche und Pausen passen bereits zu deinem Ziel." });
  }

  if (mode === "time") {
    for (const d of days) {
      const list = d.exercises.map((e) => ({ ...e }));
      const minutes = () => estimateDayMinutes(list.map((e) => ({ estimatedMinutes: estimateExerciseMinutes(getExercise(e.exerciseId)!, { ...e, targetRir: e.targetRir ?? 2 }) })));
      const before = minutes();
      if (before <= profile.sessionMinutes + 3) continue;
      // 1. Pausen von Isolationsübungen auf 60 s
      for (const e of list) {
        if (minutes() <= profile.sessionMinutes) break;
        const ex = getExercise(e.exerciseId)!;
        if (ex.mechanics === "isolation" && e.restSeconds > 60) e.restSeconds = 60;
      }
      // 2. Sätze von Isolationsübungen (von hinten) reduzieren, nie unter 2
      for (let round = 0; round < 3 && minutes() > profile.sessionMinutes; round++)
        for (let i = list.length - 1; i >= 0 && minutes() > profile.sessionMinutes; i--) {
          const ex = getExercise(list[i].exerciseId)!;
          if (ex.mechanics === "isolation" && list[i].sets > 2) list[i].sets -= 1;
        }
      const after = minutes();
      for (const e of list) {
        const orig = d.exercises.find((x) => x.key === e.key)!;
        const reason = `${d.name}: geschätzt ${before} min, deine verfügbare Zeit ${profile.sessionMinutes} min (nach Anpassung ca. ${after} min). Gekürzt wird zuerst bei Isolationsübungen, Grundübungen bleiben unverändert.`;
        if (e.restSeconds !== orig.restSeconds)
          add({ dayKey: d.key, exerciseKey: e.key, field: "restSeconds", from: `${orig.restSeconds} s`, to: `${e.restSeconds} s`, patch: { restSeconds: e.restSeconds }, reason });
        if (e.sets !== orig.sets) add({ dayKey: d.key, exerciseKey: e.key, field: "sets", from: `${orig.sets} Sätze`, to: `${e.sets} Sätze`, patch: { sets: e.sets }, reason });
      }
      if (after > profile.sessionMinutes + 3)
        findings.push({ tone: "warning", text: `${d.name} bleibt auch gekürzt bei ca. ${after} min. Erwäge, eine Übung zu entfernen.` });
    }
    if (!proposals.length && !findings.some((f) => f.tone === "warning")) findings.push({ tone: "info", text: "Alle Einheiten passen bereits in deine verfügbare Zeit." });
  }
  return { proposals, findings };
}

/** Übernimmt ausgewählte Vorschläge (unveränderliche Kopie). */
export function applyProposals(days: DraftDay[], proposals: Proposal[]): DraftDay[] {
  const byKey = new Map<string, Proposal[]>();
  for (const p of proposals) byKey.set(p.exerciseKey, [...(byKey.get(p.exerciseKey) ?? []), p]);
  return days.map((d) => ({
    ...d,
    exercises: d.exercises.map((e) => {
      const ps = byKey.get(e.key);
      if (!ps) return e;
      let next = { ...e };
      for (const p of ps) next = { ...next, ...p.patch };
      const touched = new Set(ps.map((p) => p.field));
      next.filled = e.filled.filter((f) => !(f === "sets" && touched.has("sets")) && !(f === "reps" && touched.has("repRange")) && !(f === "rest" && touched.has("restSeconds")));
      next.info = [...e.info, `Von Spotter angepasst: ${ps.map((p) => `${p.from} → ${p.to}`).join(", ")}.`];
      return next;
    }),
  }));
}
