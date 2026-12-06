/**
 * Progression Engine (Double Progression mit RIR-Prüfung).
 *
 * Grundsätze:
 * - Empfehlungen basieren nie ausschließlich auf einer einzelnen Einheit,
 *   außer die Last war eindeutig zu leicht (RIR deutlich über Ziel).
 * - Jede Empfehlung enthält eine Begründung und ist vom Nutzer überschreibbar.
 * - Reine Funktionen: keine I/O, vollständig testbar.
 */

export const PROGRESSION_ENGINE_VERSION = "1.0.0";

export interface SetPerformance {
  weightKg: number;
  reps: number;
  /** Reps in Reserve, sofern angegeben. */
  rir?: number | null;
}

export interface SessionPerformance {
  /** ISO-Datum der Einheit. */
  date: string;
  /** Nur Arbeitssätze (keine Aufwärmsätze). */
  sets: SetPerformance[];
}

export interface ProgressionInput {
  repMin: number;
  repMax: number;
  targetRir: number;
  targetSets: number;
  /** Kleinste sinnvolle Gewichtssteigerung (kg). 0 = Körpergewicht/Band. */
  incrementKg: number;
  model?: "hypertrophy" | "strength";
  /** "assisted": Gewicht ist Unterstützung (weniger = schwerer), z. B. Klimmzugmaschine. */
  loadMode?: "load" | "assisted";
  /** Neueste Einheit zuerst. */
  history: SessionPerformance[];
}

export type RecommendationKind =
  | "first_session"
  | "increase_weight"
  | "increase_reps"
  | "hold"
  | "reduce_weight";

export type ProgressionFlag = "stagnation" | "regression" | "grinding" | "too_light";

export interface SetTarget {
  weightKg: number | null;
  reps: number;
}

export interface ProgressionRecommendation {
  kind: RecommendationKind;
  targets: SetTarget[];
  reason: string;
  confidence: "low" | "medium" | "high";
  flags: ProgressionFlag[];
  basedOnSessions: number;
  engineVersion: string;
}

// ───────────────────────── 1RM & Rekorde ─────────────────────────

/** Obergrenze für Wiederholungen (inkl. RIR), bis zu der Epley sinnvoll schätzt. */
const E1RM_MAX_REPS = 15;

/**
 * Geschätztes 1RM nach Epley: w × (1 + r / 30), mit r = Wiederholungen + RIR.
 * Bei sehr hohen Wiederholungszahlen ungenau, daher null.
 */
export function estimateOneRepMax(weightKg: number, reps: number, rir?: number | null): number | null {
  if (weightKg <= 0 || reps <= 0) return null;
  const r = reps + Math.max(0, rir ?? 0);
  if (r > E1RM_MAX_REPS) return null;
  if (r === 1) return round1(weightKg);
  return round1(weightKg * (1 + r / 30));
}

export function bestE1rm(session: SessionPerformance): number | null {
  let best: number | null = null;
  for (const s of session.sets) {
    const e = estimateOneRepMax(s.weightKg, s.reps, s.rir);
    if (e !== null && (best === null || e > best)) best = e;
  }
  return best;
}

export interface PersonalBests {
  maxWeightKg: number | null;
  maxE1rmKg: number | null;
  /** Meiste Wiederholungen je Gewicht (Schlüssel: Gewicht als String). */
  maxRepsAtWeight: Record<string, number>;
}

export type PrType = "weight" | "e1rm" | "reps_at_weight";

export interface PrEvent {
  type: PrType;
  set: SetPerformance;
  previous: number | null;
  value: number;
}

export function emptyBests(): PersonalBests {
  return { maxWeightKg: null, maxE1rmKg: null, maxRepsAtWeight: {} };
}

/** Erkennt neue persönliche Rekorde in einer Einheit und liefert aktualisierte Bestwerte. */
export function detectPersonalRecords(
  sets: SetPerformance[],
  previous: PersonalBests,
): { events: PrEvent[]; bests: PersonalBests } {
  const bests: PersonalBests = {
    maxWeightKg: previous.maxWeightKg,
    maxE1rmKg: previous.maxE1rmKg,
    maxRepsAtWeight: { ...previous.maxRepsAtWeight },
  };
  const hadHistory = previous.maxWeightKg !== null;
  const events: PrEvent[] = [];
  for (const s of sets) {
    if (s.reps <= 0) continue;
    if (s.weightKg > 0 && (bests.maxWeightKg === null || s.weightKg > bests.maxWeightKg)) {
      if (hadHistory) events.push({ type: "weight", set: s, previous: bests.maxWeightKg, value: s.weightKg });
      bests.maxWeightKg = s.weightKg;
    }
    const e = estimateOneRepMax(s.weightKg, s.reps);
    if (e !== null && (bests.maxE1rmKg === null || e > bests.maxE1rmKg)) {
      if (hadHistory) events.push({ type: "e1rm", set: s, previous: bests.maxE1rmKg, value: e });
      bests.maxE1rmKg = e;
    }
    const key = String(s.weightKg);
    const prevReps = bests.maxRepsAtWeight[key];
    if (prevReps === undefined || s.reps > prevReps) {
      if (prevReps !== undefined) events.push({ type: "reps_at_weight", set: s, previous: prevReps, value: s.reps });
      bests.maxRepsAtWeight[key] = s.reps;
    }
  }
  return { events: dedupeEvents(events), bests };
}

function dedupeEvents(events: PrEvent[]): PrEvent[] {
  // Pro Typ nur den besten Rekord der Einheit melden.
  const best = new Map<PrType, PrEvent>();
  for (const e of events) {
    const cur = best.get(e.type);
    if (!cur || e.value > cur.value) best.set(e.type, e);
  }
  return [...best.values()];
}

// ───────────────────────── Empfehlung ─────────────────────────

export function recommendProgression(input: ProgressionInput): ProgressionRecommendation {
  const { repMin, repMax, targetRir, targetSets } = input;
  const history = input.history.filter((h) => h.sets.some((s) => s.reps > 0));
  const base = { flags: [] as ProgressionFlag[], basedOnSessions: Math.min(history.length, 3), engineVersion: PROGRESSION_ENGINE_VERSION };

  if (history.length === 0) {
    return {
      ...base,
      kind: "first_session",
      targets: Array.from({ length: targetSets }, () => ({ weightKg: null, reps: repMax })),
      reason: `Wähle ein Gewicht, mit dem du ${repMin}–${repMax} Wiederholungen schaffst und noch etwa ${targetRir} im Tank hast.`,
      confidence: "low",
    };
  }

  if (input.loadMode === "assisted") return recommendAssisted(input, history, base);

  const last = history[0];
  const prev = history[1];
  const weight = workingWeight(last);
  const atWeight = last.sets.filter((s) => s.weightKg === weight);
  const reps = atWeight.map((s) => s.reps);
  const flags: ProgressionFlag[] = [];

  const rirKnown = atWeight.filter((s) => s.rir !== null && s.rir !== undefined).map((s) => s.rir as number);
  const minRir = rirKnown.length ? Math.min(...rirKnown) : null;
  const avgRir = rirKnown.length ? rirKnown.reduce((a, b) => a + b, 0) / rirKnown.length : null;
  if (minRir !== null && minRir < targetRir - 1) flags.push("grinding");
  if (avgRir !== null && avgRir >= targetRir + 2) flags.push("too_light");

  const hitTop = atWeight.length >= targetSets && reps.every((r) => r >= repMax);
  const lastE1rm = bestE1rm(last);
  const prevE1rm = prev ? bestE1rm(prev) : null;
  const trendOk = prev !== undefined && prevE1rm !== null && lastE1rm !== null && lastE1rm >= prevE1rm * 0.98;

  // Stagnation / Rückgang über mehrere Einheiten
  const sameWeightSessions = history.filter((h) => workingWeight(h) === weight).slice(0, 3);
  if (sameWeightSessions.length >= 3) {
    const totals = sameWeightSessions.map((h) => h.sets.filter((s) => s.weightKg === weight).reduce((a, s) => a + s.reps, 0));
    if (totals[0] <= totals[2]) flags.push("stagnation");
  }
  const belowMin = (h: SessionPerformance) => {
    const w = workingWeight(h);
    const s = h.sets.filter((x) => x.weightKg === w);
    return s.filter((x) => x.reps < repMin).length >= Math.ceil(s.length / 2);
  };
  const consecutiveBelow = countLeading(history, belowMin);
  if (consecutiveBelow >= 2) flags.push("regression");

  const isBodyweight = input.incrementKg <= 0 || weight <= 0;

  // 1) Gewichtssteigerung
  if (hitTop && !flags.includes("grinding") && !isBodyweight && (trendOk || flags.includes("too_light"))) {
    const newWeight = roundToIncrement(weight + input.incrementKg, input.incrementKg);
    const e1 = lastE1rm ?? estimateOneRepMax(weight, repMax) ?? weight;
    const est = clampInt(Math.floor(30 * (e1 / newWeight - 1)) - targetRir, repMin, repMax);
    return {
      ...base,
      flags,
      kind: "increase_weight",
      targets: Array.from({ length: targetSets }, () => ({ weightKg: newWeight, reps: est })),
      reason: `Du hast alle Sätze mit ${fmtKg(weight)} im oberen Bereich (${repMax} Wdh.) geschafft${
        trendOk ? " und deine Leistung ist stabil" : " mit viel Reserve"
      }. Steigere auf ${fmtKg(newWeight)} und starte bei ${est} Wiederholungen.`,
      confidence: trendOk && rirKnown.length ? "high" : "medium",
    };
  }

  // 2) Oberes Ende erreicht, aber noch nicht bestätigt (nur eine Einheit oder Grenzleistung)
  if (hitTop) {
    const why = flags.includes("grinding")
      ? "Die Sätze waren sehr nah am Muskelversagen."
      : isBodyweight
        ? "Bei dieser Übung steigerst du über Wiederholungen, Tempo oder eine schwerere Variante."
        : "Bestätige die Leistung noch einmal, bevor das Gewicht steigt.";
    return {
      ...base,
      flags,
      kind: isBodyweight ? "increase_reps" : "hold",
      targets: Array.from({ length: targetSets }, () => ({
        weightKg: isBodyweight ? weight || null : weight,
        reps: isBodyweight ? repMax + 1 : repMax,
      })),
      reason: `Oberer Wiederholungsbereich erreicht. ${why}`,
      confidence: "medium",
    };
  }

  // 3) Wiederholt unter dem Zielbereich → Gewicht reduzieren
  if (flags.includes("regression") && !isBodyweight) {
    const reduced = roundToIncrement(Math.max(input.incrementKg, weight * 0.9), input.incrementKg);
    return {
      ...base,
      flags,
      kind: "reduce_weight",
      targets: Array.from({ length: targetSets }, () => ({ weightKg: reduced, reps: repMin + 1 })),
      reason: `Zweimal in Folge unter ${repMin} Wiederholungen. Reduziere auf ${fmtKg(reduced)} und prüfe Pausenzeit, Schlaf und Gesamtermüdung.`,
      confidence: "medium",
    };
  }

  // 4) Einmalig unter dem Zielbereich → Gewicht halten
  if (belowMin(last)) {
    return {
      ...base,
      flags,
      kind: "hold",
      targets: Array.from({ length: targetSets }, () => ({ weightKg: weight || null, reps: repMin })),
      reason: `Letztes Mal unter ${repMin} Wiederholungen. Halte ${fmtKg(weight)} und ziele auf mindestens ${repMin} pro Satz.`,
      confidence: "medium",
    };
  }

  // 5) Im Zielbereich → Wiederholungen steigern (erst angleichen, dann steigern)
  const targetsReps = repProgression(reps, targetSets, repMax);
  const stagnationNote = flags.includes("stagnation")
    ? " Seit drei Einheiten keine Steigerung: achte auf ausreichende Pausen und Erholung. Hält das an, kann ein Übungswechsel helfen."
    : "";
  return {
    ...base,
    flags,
    kind: "increase_reps",
    targets: targetsReps.map((r) => ({ weightKg: weight || null, reps: r })),
    reason: `Halte ${fmtKg(weight)} und hol dir in den schwächeren Sätzen eine Wiederholung mehr.${stagnationNote}`,
    confidence: history.length >= 2 ? "high" : "medium",
  };
}

/**
 * Unterstützte Übungen: Fortschritt heißt weniger Unterstützung. Kein 1RM, keine Lastrekorde.
 * Arbeitsgewicht = häufigste Unterstützung der letzten Einheit.
 */
function recommendAssisted(
  input: ProgressionInput,
  history: SessionPerformance[],
  base: Pick<ProgressionRecommendation, "flags" | "basedOnSessions" | "engineVersion">,
): ProgressionRecommendation {
  const { repMin, repMax, targetRir, targetSets, incrementKg } = input;
  const last = history[0];
  const assist = workingWeight(last);
  const atAssist = last.sets.filter((s) => s.weightKg === assist);
  const reps = atAssist.map((s) => s.reps);
  const flags: ProgressionFlag[] = [];
  const rirKnown = atAssist.filter((s) => s.rir !== null && s.rir !== undefined).map((s) => s.rir as number);
  if (rirKnown.length && Math.min(...rirKnown) < targetRir - 1) flags.push("grinding");
  const hitTop = atAssist.length >= targetSets && reps.every((r) => r >= repMax);
  const below = (h: SessionPerformance) => {
    const w = workingWeight(h);
    const list = h.sets.filter((x) => x.weightKg === w);
    return list.filter((x) => x.reps < repMin).length >= Math.ceil(list.length / 2);
  };
  const fmt = (kg: number) => (kg <= 0 ? "ohne Unterstützung" : `${String(kg).replace(".", ",")} kg Unterstützung`);
  const all = (weightKg: number | null, r: number) => Array.from({ length: targetSets }, () => ({ weightKg, reps: r }));

  if (hitTop && !flags.includes("grinding")) {
    if (assist <= 0)
      return {
        ...base,
        flags,
        kind: "increase_reps",
        targets: all(null, repMax + 1),
        reason: "Du schaffst den oberen Wiederholungsbereich ohne Unterstützung. Steigere über Wiederholungen oder wechsle zur freien Variante.",
        confidence: "medium",
      };
    const next = Math.max(0, roundToIncrement(assist - incrementKg, incrementKg || 1));
    return {
      ...base,
      flags,
      kind: "increase_weight",
      targets: all(next || null, repMin),
      reason: `Alle Sätze mit ${fmt(assist)} im oberen Bereich (${repMax} Wdh.) geschafft. Reduziere auf ${fmt(next)} und starte bei ${repMin} Wiederholungen.`,
      confidence: rirKnown.length ? "high" : "medium",
    };
  }
  if (history.length >= 2 && below(history[0]) && below(history[1])) {
    flags.push("regression");
    const more = roundToIncrement(assist + Math.max(incrementKg, 1), incrementKg || 1);
    return {
      ...base,
      flags,
      kind: "reduce_weight",
      targets: all(more, repMin + 1),
      reason: `Zweimal in Folge unter ${repMin} Wiederholungen. Erhöhe die Unterstützung auf ${fmt(more)}.`,
      confidence: "medium",
    };
  }
  return {
    ...base,
    flags,
    kind: "increase_reps",
    targets: repProgression(reps, targetSets, repMax).map((r) => ({ weightKg: assist || null, reps: r })),
    reason: `Halte ${fmt(assist)} und hol dir in den schwächeren Sätzen eine Wiederholung mehr.`,
    confidence: history.length >= 2 ? "high" : "medium",
  };
}

/**
 * Wiederholungsziele: schwächere Sätze an den besten Satz angleichen;
 * sind alle Sätze gleich, steigt der erste Satz um eine Wiederholung.
 * Beispiel: 10/9/8 → 10/10/9.
 */
export function repProgression(lastReps: number[], targetSets: number, repMax: number): number[] {
  const reps = [...lastReps];
  while (reps.length < targetSets) reps.push(reps[reps.length - 1] ?? 0);
  const sliced = reps.slice(0, targetSets);
  const best = Math.max(...sliced);
  const allEqual = sliced.every((r) => r === best);
  if (allEqual) return sliced.map((r, i) => Math.min(repMax, i === 0 ? r + 1 : r));
  return sliced.map((r) => Math.min(repMax, r < best ? r + 1 : r));
}

// ───────────────────────── Ermüdung / Deload ─────────────────────────

export interface ExerciseTrend {
  exerciseId: string;
  /** Beste e1RM pro Einheit, neueste zuerst. */
  e1rmSeries: number[];
}

export interface FatigueAssessment {
  recommendDeload: boolean;
  decliningExercises: string[];
  reason: string;
}

/**
 * Deload-Empfehlung auf Basis von Leistungsdaten, nicht nach Kalender:
 * Mehrere Übungen zeigen in den letzten zwei Einheiten einen Leistungsabfall
 * gegenüber ihrem jüngsten Bestwert.
 */
export function assessFatigue(trends: ExerciseTrend[], reportedFatigue?: number | null): FatigueAssessment {
  const tracked = trends.filter((t) => t.e1rmSeries.length >= 4);
  const declining = tracked
    .filter((t) => {
      const [a, b, ...rest] = t.e1rmSeries;
      const ref = Math.max(...rest.slice(0, 4));
      return a < ref * 0.97 && b < ref * 0.97;
    })
    .map((t) => t.exerciseId);
  const share = tracked.length ? declining.length / tracked.length : 0;
  const highFatigue = (reportedFatigue ?? 0) >= 4;
  const recommend = (declining.length >= 2 && share >= 0.3) || (highFatigue && declining.length >= 1);
  return {
    recommendDeload: recommend,
    decliningExercises: declining,
    reason: recommend
      ? `Bei ${declining.length} von ${tracked.length} Übungen ist die Leistung zwei Einheiten in Folge gesunken. Eine leichtere Woche (ca. halbes Volumen, gleiche Übungen) kann die Erholung verbessern.`
      : tracked.length === 0
        ? "Noch zu wenige Daten für eine Ermüdungsbewertung."
        : "Keine Anzeichen für eine notwendige Entlastungswoche.",
  };
}

// ───────────────────────── Hilfen ─────────────────────────

/** Arbeitsgewicht = Gewicht, mit dem die meisten Sätze absolviert wurden (bei Gleichstand das höhere). */
export function workingWeight(session: SessionPerformance): number {
  const counts = new Map<number, number>();
  for (const s of session.sets) if (s.reps > 0) counts.set(s.weightKg, (counts.get(s.weightKg) ?? 0) + 1);
  let best = 0;
  let bestCount = -1;
  for (const [w, c] of counts) {
    if (c > bestCount || (c === bestCount && w > best)) {
      best = w;
      bestCount = c;
    }
  }
  return best;
}

export function roundToIncrement(value: number, increment: number): number {
  if (increment <= 0) return round1(value);
  return round1(Math.round(value / increment) * increment);
}

function countLeading<T>(arr: T[], pred: (t: T) => boolean): number {
  let n = 0;
  for (const x of arr) {
    if (!pred(x)) break;
    n++;
  }
  return n;
}

function clampInt(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(n)));
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function fmtKg(kg: number): string {
  if (kg <= 0) return "Körpergewicht";
  return `${String(kg).replace(".", ",")} kg`;
}
