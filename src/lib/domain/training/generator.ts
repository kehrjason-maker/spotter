import { EXERCISES, requireExercise } from "../exercises/catalog";
import type { Equipment, Exercise } from "../exercises/types";
import {
  MUSCLE_LABELS_DE,
  MUSCLE_SIZE,
  PLANNED_MUSCLES,
  PRIORITY_GROUP_LABELS_DE,
  musclesForPriorities,
  type Muscle,
} from "../muscles";
import {
  SPLIT_LABELS_DE,
  type DayKind,
  type GeneratedPlan,
  type PlanIssue,
  type PlannedDay,
  type PlannedExercise,
  type Prescription,
  type SplitType,
  type TrainingProfile,
  type TrainingStyle,
} from "./types";
import { computeVolume, INDIRECT_WEIGHT, weeklyVolumeTargets } from "./volume";
import { validatePlan } from "./validate";

export const TRAINING_ENGINE_VERSION = "1.0.0";

// ───────────────────────── Zeitmodell ─────────────────────────
export const GENERAL_WARMUP_MINUTES = 5;
const WORK_SECONDS_PER_SET = 45;
const WORK_SECONDS_PER_SET_UNILATERAL = 80;
const CHANGEOVER_MINUTES = 1;
const WARMUP_SET_MINUTES = 1.25;

export function estimateExerciseMinutes(ex: Exercise, p: Prescription): number {
  const work = (ex.unilateral ? WORK_SECONDS_PER_SET_UNILATERAL : WORK_SECONDS_PER_SET) / 60;
  const minutes =
    p.warmupSets * WARMUP_SET_MINUTES +
    p.sets * work +
    Math.max(0, p.sets - 1) * (p.restSeconds / 60) +
    ex.setupMinutes +
    CHANGEOVER_MINUTES;
  return Math.round(minutes * 10) / 10;
}

export function estimateDayMinutes(exercises: Pick<PlannedExercise, "estimatedMinutes">[]): number {
  if (exercises.length === 0) return 0;
  return Math.round(GENERAL_WARMUP_MINUTES + exercises.reduce((s, e) => s + e.estimatedMinutes, 0));
}

// ───────────────────────── Split-Auswahl ─────────────────────────

export function deriveStyle(p: Pick<TrainingProfile, "primaryGoal" | "secondaryGoal">): TrainingStyle {
  const sec = p.secondaryGoal ?? null;
  const hyper = ["muscle_gain", "recomposition"];
  if (p.primaryGoal === "strength") return sec && hyper.includes(sec) ? "powerbuilding" : "strength";
  if (sec === "strength") return "powerbuilding";
  if (p.primaryGoal === "general_fitness" || p.primaryGoal === "performance") return "general";
  return "hypertrophy";
}

export function selectSplit(p: Pick<TrainingProfile, "daysPerWeek">): SplitType {
  const d = clamp(Math.round(p.daysPerWeek), 1, 6);
  if (d <= 3) return "full_body";
  if (d === 4) return "upper_lower";
  if (d === 5) return "upper_lower_ppl";
  return "push_pull_legs";
}

const DAY_TEMPLATES: Record<Exclude<SplitType, "custom" | "push_pull">, DayKind[]> = {
  full_body: ["full_body", "full_body", "full_body"],
  upper_lower: ["upper", "lower", "upper", "lower"],
  upper_lower_ppl: ["upper", "lower", "push", "pull", "legs"],
  push_pull_legs: ["push", "pull", "legs", "push", "pull", "legs"],
};

const DAY_MUSCLES: Record<DayKind, Muscle[]> = {
  full_body: [...PLANNED_MUSCLES],
  upper: ["chest", "lats", "upper_back", "side_delts", "rear_delts", "biceps", "triceps"],
  lower: ["quads", "hamstrings", "glutes", "calves", "abs"],
  push: ["chest", "side_delts", "triceps"],
  pull: ["lats", "upper_back", "rear_delts", "biceps"],
  legs: ["quads", "hamstrings", "glutes", "calves", "abs"],
};

/**
 * Kleine Muskeln, die bei Priorisierung zusätzlich an Tagen trainiert werden
 * dürfen, die sie laut Split nicht enthalten (Frequenzerhöhung, geringe
 * systemische Ermüdung).
 */
const FREQUENCY_BOOST_ELIGIBLE: Muscle[] = ["side_delts", "rear_delts", "biceps", "triceps", "calves", "abs"];

const DAY_NAMES: Record<DayKind, string> = {
  full_body: "Ganzkörper",
  upper: "Oberkörper",
  lower: "Unterkörper",
  push: "Push",
  pull: "Pull",
  legs: "Beine",
};

const DEFAULT_WEEKDAYS: Record<number, number[]> = {
  1: [0],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
};

// ───────────────────────── Generator ─────────────────────────

interface DayState {
  kind: DayKind;
  muscles: Set<Muscle>;
  demand: Map<Muscle, number>;
  exercises: PlannedExercise[];
}

export function generatePlan(profile: TrainingProfile): GeneratedPlan {
  const p = normalizeProfile(profile);
  const style = deriveStyle(p);
  const split = selectSplit(p);
  const priorityMuscles = musclesForPriorities(p.priorities);
  const targets = weeklyVolumeTargets({ experience: p.experience, style, priorityMuscles });
  const available = availableExercises(p);
  const issues: PlanIssue[] = [];

  const template = DAY_TEMPLATES[split as keyof typeof DAY_TEMPLATES].slice(0, p.daysPerWeek);
  const days: DayState[] = template.map((kind) => ({
    kind,
    muscles: new Set(DAY_MUSCLES[kind]),
    demand: new Map(),
    exercises: [],
  }));

  // 1) Frequenzerhöhung für priorisierte kleine Muskeln, wenn der Split sie
  //    seltener als 3× pro Woche vorsieht.
  for (const m of priorityMuscles) {
    if (!FREQUENCY_BOOST_ELIGIBLE.includes(m)) continue;
    const nativeCount = days.filter((d) => d.muscles.has(m)).length;
    if (nativeCount >= 3) continue;
    for (const d of days) d.muscles.add(m);
  }

  // 1b) Zeitbudget: Zielvolumen an die realistische Wochenkapazität anpassen.
  const capacityNotes = fitTargetsToCapacity(targets, priorityMuscles, p.daysPerWeek, p.sessionMinutes);
  if (capacityNotes) issues.push(capacityNotes);

  // 2) Wochenvolumen auf Tage verteilen.
  const muscleOrder = orderMuscles(priorityMuscles, p.priorities);
  const dayLoad = days.map(() => 0);
  for (const m of muscleOrder) {
    const target = targets[m];
    if (target <= 0) continue;
    const eligible = days.map((d, i) => (d.muscles.has(m) ? i : -1)).filter((i) => i >= 0);
    if (eligible.length === 0) continue;
    const freq = chooseFrequency(target, eligible.length, priorityMuscles.has(m));
    const isNative = (i: number) => (DAY_MUSCLES[days[i].kind].includes(m) ? 0 : 1);
    const chosen = [...eligible]
      .sort((a, b) => isNative(a) - isNative(b) || dayLoad[a] - dayLoad[b] || a - b)
      .slice(0, freq)
      .sort((a, b) => a - b);
    const perDay = target / freq;
    for (const i of chosen) {
      days[i].demand.set(m, perDay);
      dayLoad[i] += perDay;
    }
  }

  // 3) Übungen pro Tag auswählen.
  const usedAcrossWeek = new Map<string, number>();
  const missingMuscles = new Set<Muscle>();
  for (const day of days) {
    fillDay(day, {
      profile: p,
      style,
      priorityMuscles,
      priorities: p.priorities,
      available,
      usedAcrossWeek,
      missingMuscles,
    });
  }
  for (const m of missingMuscles) {
    issues.push({
      severity: "warning",
      code: "no_exercise_for_muscle",
      message: `Für ${MUSCLE_LABELS_DE[m]} gibt es mit deinem Equipment und deinen Ausschlüssen keine passende Übung.`,
    });
  }

  // 4) Reihenfolge: Prioritäten zuerst, dann Verbund- vor Isolationsübungen.
  for (const day of days) sortDayExercises(day, priorityMuscles);

  // 5) Zeitbudget einhalten.
  const trimmed = new Set<Muscle>();
  for (const day of days) trimToBudget(day, days, targets, p.sessionMinutes, priorityMuscles, trimmed);
  if (trimmed.size > 0) {
    const names = [...trimmed].map((m) => MUSCLE_LABELS_DE[m]).join(", ");
    issues.push({
      severity: "warning",
      code: "volume_reduced_for_time",
      message: `Damit jede Einheit in ${p.sessionMinutes} Minuten passt, wurde das Volumen reduziert für: ${names}.`,
    });
  }

  // 6) Wochentage zuordnen und benennen.
  const weekdays = assignWeekdays(p.daysPerWeek, p.preferredWeekdays);
  const kindCounter = new Map<DayKind, number>();
  const plannedDays: PlannedDay[] = days.map((d, i) => {
    const n = (kindCounter.get(d.kind) ?? 0) + 1;
    kindCounter.set(d.kind, n);
    const total = template.filter((k) => k === d.kind).length;
    const suffix = total > 1 ? ` ${String.fromCharCode(64 + n)}` : "";
    return {
      key: `day_${i + 1}`,
      name: `${DAY_NAMES[d.kind]}${suffix}`,
      kind: d.kind,
      weekday: weekdays[i] ?? null,
      exercises: d.exercises,
      estimatedMinutes: estimateDayMinutes(d.exercises),
    };
  });

  // 7) Überschießendes Volumen (z. B. durch indirekte Belastung) zurücknehmen.
  trimOvershoot(plannedDays, targets);
  for (const d of plannedDays) d.estimatedMinutes = estimateDayMinutes(d.exercises);
  const volume = computeVolume(plannedDays, targets);

  const plan: GeneratedPlan = {
    engineVersion: TRAINING_ENGINE_VERSION,
    split,
    style,
    days: plannedDays,
    volume,
    issues,
    rationale: [],
  };
  plan.issues.push(...validatePlan(plan, p));
  plan.rationale = buildRationale(plan, p, priorityMuscles);
  return plan;
}

// ───────────────────────── Hilfsfunktionen ─────────────────────────

type NormalizedProfile = Required<Omit<TrainingProfile, "secondaryGoal">> & Pick<TrainingProfile, "secondaryGoal">;

export function normalizeProfile(p: TrainingProfile): NormalizedProfile {
  const equipment = new Set<Equipment>(p.equipment);
  equipment.add("bodyweight");
  return {
    ...p,
    daysPerWeek: clamp(Math.round(p.daysPerWeek), 1, 6),
    sessionMinutes: clamp(Math.round(p.sessionMinutes), 20, 150),
    preferredWeekdays: p.preferredWeekdays ?? [],
    equipment: [...equipment],
    excludedExerciseIds: p.excludedExerciseIds ?? [],
    preferredExerciseIds: p.preferredExerciseIds ?? [],
    limitations: p.limitations ?? [],
    priorities: (p.priorities ?? []).slice(0, 3),
  };
}

function availableExercises(p: NormalizedProfile): Exercise[] {
  const eq = new Set(p.equipment);
  const excluded = new Set(p.excludedExerciseIds);
  const limits = new Set(p.limitations);
  return EXERCISES.filter(
    (e) =>
      e.category === "strength" &&
      e.pattern !== "core_stability" && // zeitbasiert, nicht für Wiederholungsplanung
      e.primary.length > 0 &&
      !excluded.has(e.id) &&
      e.equipment.every((x) => eq.has(x)) &&
      !e.jointStress.some((j) => limits.has(j)),
  );
}

function orderMuscles(priorityMuscles: Set<Muscle>, priorities: readonly string[]): Muscle[] {
  const sizeRank = { large: 0, medium: 1, small: 2 } as const;
  return [...PLANNED_MUSCLES].sort((a, b) => {
    const pa = priorityMuscles.has(a) ? 0 : 1;
    const pb = priorityMuscles.has(b) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    if (pa === 0 && priorities.length) {
      // Reihenfolge der Nutzerpriorität beibehalten
      return priorityIndex(a, priorities) - priorityIndex(b, priorities);
    }
    return sizeRank[MUSCLE_SIZE[a]] - sizeRank[MUSCLE_SIZE[b]];
  });
}

function priorityIndex(m: Muscle, priorities: readonly string[]): number {
  const groups = priorities as readonly (keyof typeof PRIORITY_GROUP_LABELS_DE)[];
  const idx = groups.findIndex((g) => musclesForPriorities([g]).has(m));
  return idx === -1 ? 99 : idx;
}

function chooseFrequency(target: number, eligible: number, isPriority: boolean): number {
  if (eligible <= 1) return eligible;
  if (isPriority) {
    // Mindestens ca. 2 Sätze pro Einheit, maximal 3 Einheiten pro Woche.
    return clamp(Math.floor(target / 2), 2, Math.min(3, eligible));
  }
  // Nicht priorisiert: 2× pro Woche, wenn genug Volumen vorhanden.
  return clamp(Math.floor(target / 3), 1, Math.min(2, eligible));
}

interface FillContext {
  profile: NormalizedProfile;
  style: TrainingStyle;
  priorityMuscles: Set<Muscle>;
  priorities: readonly string[];
  available: Exercise[];
  usedAcrossWeek: Map<string, number>;
  missingMuscles: Set<Muscle>;
}

const MAX_EXERCISES_PER_DAY = 9;

function fillDay(day: DayState, ctx: FillContext) {
  const order = orderMuscles(ctx.priorityMuscles, ctx.priorities).filter((m) => day.demand.has(m));
  const used = new Set<string>();
  const maxSets = ctx.profile.experience === "beginner" ? 3 : 4;
  let guard = 0;

  for (const m of order) {
    while (guard++ < 100) {
      const remaining = day.demand.get(m) ?? 0;
      const minRemaining = ctx.priorityMuscles.has(m) || MUSCLE_SIZE[m] === "large" ? 1.5 : 2;
      if (remaining < minRemaining || day.exercises.length >= MAX_EXERCISES_PER_DAY) break;
      const firstForMuscle = !day.exercises.some((pe) => requireExercise(pe.exerciseId).primary.includes(m));
      const ex = pickExercise(m, day, used, firstForMuscle, ctx);
      if (!ex) {
        if (firstForMuscle) ctx.missingMuscles.add(m);
        break;
      }
      const sets = clamp(Math.round(remaining), 2, maxSets);
      const presc = prescribe(ex, m, ctx, day);
      presc.sets = sets;
      const pe: PlannedExercise = {
        exerciseId: ex.id,
        targetMuscle: m,
        isPriority: ctx.priorityMuscles.has(m),
        ...presc,
        estimatedMinutes: estimateExerciseMinutes(ex, presc),
      };
      day.exercises.push(pe);
      used.add(ex.id);
      ctx.usedAcrossWeek.set(ex.id, (ctx.usedAcrossWeek.get(ex.id) ?? 0) + 1);
      for (const pm of ex.primary) if (day.demand.has(pm)) day.demand.set(pm, (day.demand.get(pm) ?? 0) - sets);
      for (const sm of ex.secondary)
        if (day.demand.has(sm)) day.demand.set(sm, (day.demand.get(sm) ?? 0) - sets * INDIRECT_WEIGHT);
    }
  }
}

function pickExercise(
  m: Muscle,
  day: DayState,
  usedToday: Set<string>,
  firstForMuscle: boolean,
  ctx: FillContext,
): Exercise | null {
  const preferred = new Set(ctx.profile.preferredExerciseIds);
  const wantsCompound = firstForMuscle && MUSCLE_SIZE[m] !== "small" && !["biceps", "triceps", "calves", "side_delts"].includes(m);
  const strengthy = ctx.style === "strength" || ctx.style === "powerbuilding";
  const hasStrengthMainToday = day.exercises.some((pe) => requireExercise(pe.exerciseId).strengthMain);
  const gymLike = ctx.profile.equipment.length > 4;

  let best: Exercise | null = null;
  let bestScore = -Infinity;
  for (const ex of ctx.available) {
    if (!ex.primary.includes(m) || usedToday.has(ex.id)) continue;
    let s = 0;
    if (preferred.has(ex.id)) s += 5;
    if (ex.primary[0] === m) s += 1.5;
    if (wantsCompound) s += ex.mechanics === "compound" ? 2 : 0;
    else s += ex.mechanics === "isolation" ? 2 : 0;
    if (strengthy && ex.strengthMain && firstForMuscle && !hasStrengthMainToday) s += 3;
    if (ctx.profile.experience === "beginner") s -= ex.difficulty === 3 ? 3 : ex.difficulty === 2 ? 0.5 : 0;
    const usedBefore = ctx.usedAcrossWeek.get(ex.id) ?? 0;
    if (usedBefore > 0 && !(strengthy && ex.strengthMain)) s -= 1.5 * usedBefore;
    // Zusätzliche Primärbelastung ohne offenen Bedarf an diesem Tag vermeiden.
    for (const other of ex.primary) {
      if (other === m) continue;
      const rem = day.demand.get(other);
      if (rem === undefined || rem <= 0) s -= 1.5;
    }
    // Gleiches Bewegungsmuster für denselben Muskel am selben Tag ist redundant.
    const samePattern = day.exercises.some((pe) => {
      const other = requireExercise(pe.exerciseId);
      return other.pattern === ex.pattern && other.primary.includes(m);
    });
    if (samePattern) s -= ctx.priorityMuscles.has(m) ? 1.5 : 2.5;
    if (gymLike && ex.loadIncrementKg === 0) s -= 3; // schwer progressiv belastbar
    if (s > bestScore) {
      bestScore = s;
      best = ex;
    }
  }
  return best;
}

export function prescribe(ex: Exercise, m: Muscle, ctx: Pick<FillContext, "profile" | "style">, day?: DayState): Prescription {
  const base = basePrescription(ex, m, ctx, day);
  if (ex.repOverride) {
    base.repMin = ex.repOverride[0];
    base.repMax = ex.repOverride[1];
  }
  // Kurze Einheiten: Pausen moderat verkürzen statt Übungen zu streichen.
  if (ctx.profile.sessionMinutes <= SHORT_SESSION_MINUTES) {
    base.restSeconds = Math.max(60, base.restSeconds - 30);
    base.warmupSets = Math.min(base.warmupSets, 2);
  }
  return base;
}

/** Einheiten bis zu dieser Länge gelten als kurz (verkürzte Pausen). */
export const SHORT_SESSION_MINUTES = 40;

function basePrescription(ex: Exercise, m: Muscle, ctx: Pick<FillContext, "profile" | "style">, day?: DayState): Prescription {
  const exp = ctx.profile.experience;
  const rirBase = exp === "beginner" ? 2 : 1;
  const strengthy = ctx.style === "strength" || ctx.style === "powerbuilding";
  const isFirstCompound = (day?.exercises.filter((e) => requireExercise(e.exerciseId).mechanics === "compound").length ?? 0) === 0;

  if (strengthy && ex.strengthMain) {
    return {
      sets: 3,
      repMin: ctx.style === "strength" ? 3 : 4,
      repMax: ctx.style === "strength" ? 5 : 6,
      targetRir: exp === "beginner" ? 3 : 2,
      restSeconds: 180,
      warmupSets: 3,
    };
  }
  if (ex.mechanics === "compound") {
    const heavyLower = ["squat", "hinge"].includes(ex.pattern);
    return {
      sets: 3,
      repMin: ctx.style === "general" ? 8 : 6,
      repMax: ctx.style === "general" ? 12 : 10,
      targetRir: rirBase + (heavyLower ? 1 : 0),
      restSeconds: heavyLower ? 150 : 120,
      warmupSets: isFirstCompound ? 2 : 1,
    };
  }
  const highRep = ["side_delts", "rear_delts", "calves", "abs"].includes(m);
  return {
    sets: 3,
    repMin: highRep ? 12 : 10,
    repMax: highRep ? 20 : 15,
    targetRir: rirBase,
    restSeconds: highRep ? 60 : 90,
    warmupSets: 0,
  };
}

function sortDayExercises(day: DayState, priorityMuscles: Set<Muscle>) {
  const sizeRank = { large: 0, medium: 1, small: 2 } as const;
  const native = new Set(DAY_MUSCLES[day.kind]);
  // 0 = Priorität (Kernmuskel des Tages), 1 = übrige, 2 = zusätzliche Frequenz-Einheit am Ende
  const rank = (m: Muscle) => (!native.has(m) ? 2 : priorityMuscles.has(m) ? 0 : 1);
  const indexed = day.exercises.map((pe, i) => ({ pe, i, ex: requireExercise(pe.exerciseId) }));
  indexed.sort((a, b) => {
    const pa = rank(a.pe.targetMuscle);
    const pb = rank(b.pe.targetMuscle);
    if (pa !== pb) return pa - pb;
    const ca = a.ex.mechanics === "compound" ? 0 : 1;
    const cb = b.ex.mechanics === "compound" ? 0 : 1;
    if (ca !== cb) return ca - cb;
    const sa = sizeRank[MUSCLE_SIZE[a.pe.targetMuscle]];
    const sb = sizeRank[MUSCLE_SIZE[b.pe.targetMuscle]];
    if (sa !== sb) return sa - sb;
    return a.i - b.i;
  });
  day.exercises = indexed.map((x) => x.pe);
  // Aufwärmsätze nur für die ersten beiden Verbundübungen.
  let compounds = 0;
  for (const pe of day.exercises) {
    const ex = requireExercise(pe.exerciseId);
    if (ex.mechanics === "compound") {
      compounds++;
      if (compounds > 2) pe.warmupSets = 0;
      else if (compounds === 2) pe.warmupSets = Math.min(pe.warmupSets, 1);
      else pe.warmupSets = Math.max(pe.warmupSets, 2);
    } else pe.warmupSets = 0;
    pe.estimatedMinutes = estimateExerciseMinutes(ex, pe);
  }
}

function trimToBudget(
  day: DayState,
  allDays: DayState[],
  targets: Record<Muscle, number>,
  budget: number,
  priorityMuscles: Set<Muscle>,
  trimmed: Set<Muscle>,
) {
  const fits = () => estimateDayMinutes(day.exercises) <= budget;
  let guard = 0;
  while (!fits() && guard++ < 200 && day.exercises.length > 0) {
    // Faire Kürzung: zuerst die Übung, deren Zielmuskel relativ zum Wochenziel
    // am stärksten versorgt ist. Priorisierte Muskeln werden zuletzt gekürzt.
    const vol = new Map(
      computeVolume(allDays.map((d) => ({ key: "", name: "", kind: d.kind, weekday: null, exercises: d.exercises, estimatedMinutes: 0 }))).map(
        (v) => [v.muscle, v.effectiveSets],
      ),
    );
    let idx = -1;
    let bestScore = -Infinity;
    day.exercises.forEach((pe, i) => {
      const t = targets[pe.targetMuscle] || 1;
      let score = (vol.get(pe.targetMuscle) ?? 0) / t;
      if (priorityMuscles.has(pe.targetMuscle)) score -= 100;
      if (requireExercise(pe.exerciseId).mechanics === "isolation") score += 0.05;
      score += i * 0.001; // bei Gleichstand spätere Übungen zuerst
      if (score > bestScore) {
        bestScore = score;
        idx = i;
      }
    });
    const pe = day.exercises[idx];
    const ex = requireExercise(pe.exerciseId);
    trimmed.add(pe.targetMuscle);
    if (pe.sets > 2) {
      pe.sets -= 1;
      pe.estimatedMinutes = estimateExerciseMinutes(ex, pe);
    } else {
      day.exercises.splice(idx, 1);
    }
  }
}

/** Durchschnittliche Minuten pro Arbeitssatz inkl. Pause (für die Kapazitätsplanung). */
const AVG_MINUTES_PER_SET = 2.7;
/** Muskeln, die bei knapper Zeit über indirektes Volumen versorgt werden können. */
const ACCESSORY_MUSCLES: Muscle[] = ["rear_delts", "biceps", "triceps", "calves", "abs", "glutes"];
/** Anteil überlappender Belastung (z. B. Rudern trifft Latissimus und oberen Rücken). */
const OVERLAP_FACTOR = 0.75;

export function weeklySetCapacity(daysPerWeek: number, sessionMinutes: number): number {
  const perSet = sessionMinutes <= SHORT_SESSION_MINUTES ? AVG_MINUTES_PER_SET - 0.5 : AVG_MINUTES_PER_SET;
  const perSession = Math.max(0, Math.floor((sessionMinutes - GENERAL_WARMUP_MINUTES - 4) / perSet));
  return perSession * daysPerWeek;
}

function fitTargetsToCapacity(
  targets: Record<Muscle, number>,
  priorityMuscles: Set<Muscle>,
  daysPerWeek: number,
  sessionMinutes: number,
): PlanIssue | null {
  const capacity = weeklySetCapacity(daysPerWeek, sessionMinutes);
  const need = () => PLANNED_MUSCLES.reduce((s, m) => s + targets[m], 0) * OVERLAP_FACTOR;
  if (need() <= capacity) return null;

  // 1) Zubehör-Muskeln (nicht priorisiert) zuerst auf indirektes Volumen reduzieren.
  for (const m of ACCESSORY_MUSCLES) {
    if (need() <= capacity) break;
    if (!priorityMuscles.has(m)) targets[m] = 0;
  }
  // 2) Übrige nicht priorisierte Muskeln proportional skalieren (mind. 3 Sätze).
  if (need() > capacity) {
    const fixed = PLANNED_MUSCLES.filter((m) => priorityMuscles.has(m)).reduce((s, m) => s + targets[m], 0);
    const flexible = PLANNED_MUSCLES.filter((m) => !priorityMuscles.has(m) && targets[m] > 0);
    const flexSum = flexible.reduce((s, m) => s + targets[m], 0);
    const room = Math.max(0, capacity / OVERLAP_FACTOR - fixed);
    const f = flexSum > 0 ? Math.min(1, room / flexSum) : 1;
    for (const m of flexible) targets[m] = Math.max(3, Math.round(targets[m] * f));
  }
  // 3) Notfalls auch priorisierte Muskeln skalieren, Vorrang bleibt erhalten.
  if (need() > capacity) {
    const f = capacity / need();
    for (const m of PLANNED_MUSCLES) if (priorityMuscles.has(m)) targets[m] = Math.max(4, Math.round(targets[m] * f));
  }
  return {
    severity: "warning",
    code: "limited_by_time",
    message: `Mit ${daysPerWeek} × ${sessionMinutes} Minuten ist das Wochenvolumen begrenzt. Kleine Muskelgruppen werden überwiegend indirekt über Grundübungen trainiert.`,
  };
}

/**
 * Reduziert Sätze von Übungen, deren Zielmuskel deutlich über dem Wochenziel
 * liegt (meist durch indirektes Volumen aus Verbundübungen).
 */
function trimOvershoot(days: PlannedDay[], targets: Record<Muscle, number>) {
  for (const m of PLANNED_MUSCLES) {
    const target = targets[m];
    if (!target) continue;
    let guard = 0;
    while (guard++ < 30) {
      const vol = computeVolume(days).find((v) => v.muscle === m);
      if (!vol || vol.effectiveSets <= target * 1.25) break;
      // Isolationsübungen für diesen Muskel mit den meisten Sätzen zuerst kürzen.
      let pick: PlannedExercise | null = null;
      for (const d of days)
        for (const pe of d.exercises) {
          const ex = requireExercise(pe.exerciseId);
          if (pe.targetMuscle !== m || ex.mechanics !== "isolation" || pe.sets <= 2) continue;
          if (!pick || pe.sets > pick.sets) pick = pe;
        }
      if (!pick) break;
      pick.sets -= 1;
      pick.estimatedMinutes = estimateExerciseMinutes(requireExercise(pick.exerciseId), pick);
    }
  }
}

export function assignWeekdays(days: number, preferred: number[] = []): number[] {
  const uniq = [...new Set(preferred.filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);
  if (uniq.length >= days) return spreadPick(uniq, days);
  const fallback = DEFAULT_WEEKDAYS[days] ?? [];
  const out = [...uniq];
  for (const d of fallback) {
    if (out.length >= days) break;
    if (!out.includes(d)) out.push(d);
  }
  for (let d = 0; out.length < days && d < 7; d++) if (!out.includes(d)) out.push(d);
  return out.sort((a, b) => a - b);
}

function spreadPick(sorted: number[], n: number): number[] {
  if (sorted.length === n) return sorted;
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(sorted[Math.floor((i * sorted.length) / n)]);
  return out;
}

function buildRationale(plan: GeneratedPlan, p: NormalizedProfile, priorityMuscles: Set<Muscle>): string[] {
  const r: string[] = [];
  const splitReason: Record<SplitType, string> = {
    full_body: `Bei ${p.daysPerWeek} Trainingstagen trainiert ein Ganzkörperplan jede Muskelgruppe mehrmals pro Woche.`,
    upper_lower: "Bei 4 Tagen erlaubt Ober-/Unterkörper zwei Einheiten pro Muskelgruppe und Woche mit ausreichend Erholung.",
    upper_lower_ppl: "Bei 5 Tagen kombiniert der Plan Ober-/Unterkörper mit Push/Pull/Beine, sodass jede Muskelgruppe zweimal pro Woche trainiert wird.",
    push_pull_legs: "Bei 6 Tagen verteilt Push/Pull/Beine das Volumen auf zwei Durchgänge pro Woche.",
    push_pull: "Push/Pull trennt Druck- und Zugbewegungen.",
    custom: "Individueller Split.",
  };
  r.push(`${SPLIT_LABELS_DE[plan.split]}: ${splitReason[plan.split]}`);
  const styleText: Record<TrainingStyle, string> = {
    hypertrophy: "Wiederholungsbereiche und Satzzahlen sind auf Muskelaufbau ausgelegt (meist 6–15 Wiederholungen, 1–2 Wiederholungen vor dem Muskelversagen).",
    strength: "Hauptübungen werden schwer mit wenigen Wiederholungen und langen Pausen trainiert, ergänzt durch Hypertrophie-Arbeit.",
    powerbuilding: "Schwere Hauptübungen für Kraft, kombiniert mit Hypertrophie-Volumen für Muskelaufbau.",
    general: "Moderates Volumen und mittlere Wiederholungsbereiche für allgemeine Fitness.",
  };
  r.push(styleText[plan.style]);
  if (p.priorities.length) {
    const labels = p.priorities.map((g) => PRIORITY_GROUP_LABELS_DE[g]).join(", ");
    const pv = plan.volume.filter((v) => priorityMuscles.has(v.muscle));
    const parts = pv.map((v) => `${MUSCLE_LABELS_DE[v.muscle]} ${fmt(v.effectiveSets)} Sätze, ${v.frequency}× pro Woche`);
    r.push(`Priorität ${labels}: mehr Wochenvolumen (${parts.join("; ")}) und diese Übungen stehen am Anfang der Einheiten.`);
  }
  const maxMin = Math.max(...plan.days.map((d) => d.estimatedMinutes));
  r.push(`Jede Einheit dauert geschätzt höchstens ${maxMin} Minuten inklusive Aufwärmen (Budget: ${p.sessionMinutes} Minuten).`);
  return r;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
