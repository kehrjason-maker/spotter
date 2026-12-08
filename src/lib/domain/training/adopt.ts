/**
 * Änderungen aus einem Training in den Plan übernehmen: Unterschiede zwischen
 * Plantag und tatsächlich trainierter Einheit erkennen und ausgewählte davon anwenden.
 * Nichts wird automatisch übernommen; der Nutzer wählt jede Änderung selbst.
 */
import { getExercise } from "../exercises/catalog";
import { defaultPrescription } from "./manual";
import { groupLabels, normalizeGroups } from "./supersets";

export interface PlanDayExercise {
  /** ID der geplanten Übung */
  id: string;
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  targetRir: number | null;
  restSeconds: number;
  warmupSets: number;
  supersetGroup: string | null;
  targetMuscle: string | null;
  isPriority: boolean;
  notes: string | null;
  setStyle?: "straight" | "dropset";
  startWeightKg?: number | null;
}

export interface TrainedExercise {
  exerciseId: string;
  plannedExerciseId: string | null;
  supersetGroup: string | null;
  /** Anzahl der Arbeits- und Drop-Sätze in der Einheit (erledigt oder nicht) */
  workingSets: number;
}

export type ChangeKind = "replace" | "remove" | "add" | "sets" | "order" | "supersets";

export interface PlanChange {
  /** Stabiler Schlüssel (aus denselben Daten serverseitig neu berechenbar) */
  key: string;
  kind: ChangeKind;
  text: string;
}

/** Eintrag des neuen Plantags: geplante Übung (bestehend) oder aus dem Training hinzugefügt. */
export interface AdoptedExercise extends Omit<PlanDayExercise, "id"> {
  /** ID der bisherigen geplanten Übung, null bei neu hinzugefügten */
  fromPlannedId: string | null;
}

const name = (id: string) => getExercise(id)?.nameDe ?? id;
const clampSets = (n: number) => Math.min(10, Math.max(1, n));
const entryKey = (t: TrainedExercise, i: number, planIds: Set<string>) => (t.plannedExerciseId && planIds.has(t.plannedExerciseId) ? t.plannedExerciseId : `add:${i}`);

/** Partition der Supersätze als vergleichbare Zeichenkette (Gruppen aus Eintragsschlüsseln). */
function partition(items: { key: string; group: string | null }[]): string {
  const groups = new Map<string, string[]>();
  for (const it of items) if (it.group) groups.set(it.group, [...(groups.get(it.group) ?? []), it.key]);
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => [...g].sort().join("+"))
    .sort()
    .join("|");
}

export function detectPlanChanges(plan: PlanDayExercise[], trained: TrainedExercise[]): PlanChange[] {
  const planIds = new Set(plan.map((p) => p.id));
  const byPlanned = new Map<string, TrainedExercise>();
  for (const t of trained) if (t.plannedExerciseId && planIds.has(t.plannedExerciseId) && !byPlanned.has(t.plannedExerciseId)) byPlanned.set(t.plannedExerciseId, t);
  const changes: PlanChange[] = [];

  for (const p of plan) {
    const t = byPlanned.get(p.id);
    if (!t) {
      changes.push({ key: `remove:${p.id}`, kind: "remove", text: `${name(p.exerciseId)} aus dem Plan entfernen` });
      continue;
    }
    if (t.exerciseId !== p.exerciseId) changes.push({ key: `replace:${p.id}`, kind: "replace", text: `${name(p.exerciseId)} durch ${name(t.exerciseId)} ersetzen` });
    if (t.workingSets > 0 && clampSets(t.workingSets) !== p.sets)
      changes.push({ key: `sets:${p.id}`, kind: "sets", text: `${name(t.exerciseId)}: ${p.sets} → ${clampSets(t.workingSets)} Sätze` });
  }
  trained.forEach((t, i) => {
    if (entryKey(t, i, planIds).startsWith("add:"))
      changes.push({ key: `add:${i}`, kind: "add", text: `${name(t.exerciseId)} hinzufügen (${clampSets(Math.max(1, t.workingSets))} Sätze)` });
  });

  const keyed = trained.map((t, i) => ({ key: entryKey(t, i, planIds), group: t.supersetGroup }));
  const trainedPlanOrder = keyed.map((k) => k.key).filter((k) => planIds.has(k));
  const planOrder = plan.map((p) => p.id).filter((id) => byPlanned.has(id));
  if (trainedPlanOrder.join() !== planOrder.join()) changes.push({ key: "order", kind: "order", text: "Reihenfolge der Übungen wie im Training" });

  const planPartition = partition(plan.filter((p) => byPlanned.has(p.id)).map((p) => ({ key: p.id, group: p.supersetGroup })));
  if (partition(keyed) !== planPartition) {
    const labels = groupLabels(trained);
    const groups = new Map<string, string[]>();
    trained.forEach((t, i) => {
      if (labels[i] && t.supersetGroup) groups.set(t.supersetGroup, [...(groups.get(t.supersetGroup) ?? []), name(t.exerciseId)]);
    });
    const desc = [...groups.values()].map((g) => g.join(" + ")).join("; ");
    changes.push({ key: "supersets", kind: "supersets", text: desc ? `Supersätze wie im Training: ${desc}` : "Supersätze auflösen wie im Training" });
  }
  return changes;
}

/** Wendet die ausgewählten Änderungen an; nicht ausgewählte Teile des Plantags bleiben unverändert. */
export function applyPlanChanges(plan: PlanDayExercise[], trained: TrainedExercise[], selected: Set<string>, id: () => string): AdoptedExercise[] {
  const planIds = new Set(plan.map((p) => p.id));
  const byPlanned = new Map<string, TrainedExercise>();
  for (const t of trained) if (t.plannedExerciseId && planIds.has(t.plannedExerciseId) && !byPlanned.has(t.plannedExerciseId)) byPlanned.set(t.plannedExerciseId, t);
  const valid = new Set(detectPlanChanges(plan, trained).map((c) => c.key));
  const on = (key: string) => selected.has(key) && valid.has(key);

  type Entry = { key: string; ex: AdoptedExercise };
  let entries: Entry[] = plan
    .filter((p) => !on(`remove:${p.id}`))
    .map((p) => {
      const t = byPlanned.get(p.id);
      const { id: plannedId, ...rest } = p;
      return {
        key: plannedId,
        ex: {
          ...rest,
          fromPlannedId: plannedId,
          exerciseId: t && on(`replace:${plannedId}`) ? t.exerciseId : p.exerciseId,
          sets: t && on(`sets:${plannedId}`) ? clampSets(t.workingSets) : p.sets,
        },
      };
    });

  // Hinzugefügte Übungen hinter die im Training vorangehende Übung setzen.
  trained.forEach((t, i) => {
    const key = entryKey(t, i, planIds);
    if (!key.startsWith("add:") || !on(key)) return;
    const pre = defaultPrescription(t.exerciseId);
    const ex: AdoptedExercise = {
      fromPlannedId: null,
      exerciseId: t.exerciseId,
      ...pre,
      sets: clampSets(Math.max(1, t.workingSets)),
      supersetGroup: null,
      targetMuscle: getExercise(t.exerciseId)?.primary[0] ?? null,
      isPriority: false,
      notes: null,
    };
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = entries.findIndex((e) => e.key === entryKey(trained[j], j, planIds));
      if (k >= 0) {
        at = k + 1;
        break;
      }
    }
    entries.splice(at, 0, { key, ex });
  });

  const trainedIndex = new Map(trained.map((t, i) => [entryKey(t, i, planIds), i]));
  if (on("order")) {
    const inWorkout = entries.filter((e) => trainedIndex.has(e.key)).sort((a, b) => (trainedIndex.get(a.key) ?? 0) - (trainedIndex.get(b.key) ?? 0));
    entries = [...inWorkout, ...entries.filter((e) => !trainedIndex.has(e.key))];
  }
  if (on("supersets")) {
    entries = entries.map((e) => {
      const i = trainedIndex.get(e.key);
      return { ...e, ex: { ...e.ex, supersetGroup: i === undefined ? null : (trained[i].supersetGroup ?? null) } };
    });
  }
  return normalizeGroups(entries.map((e) => e.ex), id);
}
