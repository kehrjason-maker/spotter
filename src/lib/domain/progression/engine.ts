/**
 * Progression Engine (Double Progression mit RIR-Prüfung).
 *
 * Grundsätze:
 * - Empfehlungen basieren nie ausschließlich auf einer einzelnen Einheit,
 *   außer die Last war eindeutig zu leicht (RIR deutlich über Ziel).
 * - Jede Empfehlung enthält eine Begründung und ist vom Nutzer überschreibbar.
 * - Reine Funktionen: keine I/O, vollständig testbar.
 */

import { isValidSetValue } from "../workout/set-input";
import { countsForProgression, countsForRecords } from "../workout/sets";

export const PROGRESSION_ENGINE_VERSION = "1.2.0";

export interface SetPerformance {
  weightKg: number;
  reps: number;
  /** Reps in Reserve, sofern angegeben. */
  rir?: number | null;
  /** Satztyp (fehlt = Arbeitssatz). Back-off- und Drop-Sätze sind keine Progressionsgrundlage. */
  type?: string;
}

export interface SessionPerformance {
  /** ISO-Datum der Einheit. */
  date: string;
  /** Nur Arbeitssätze (keine Aufwärmsätze). */
  sets: SetPerformance[];
  /** Training wurde abgebrochen (Status „aborted“) – kein belastbarer Vergleichswert für Verläufe. */
  aborted?: boolean;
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
  /** Leistungsverlauf über vergleichbare Einheiten (gleiche Übung). */
  trend?: TrendAnalysis;
}

// ───────────────────────── Leistungsverlauf ─────────────────────────

export type TrendState = "insufficient_data" | "progressing" | "fluctuation" | "bad_day" | "declining" | "stagnation";

export interface TrendAnalysis {
  state: TrendState;
  /** Anzahl der ausgewerteten Einheiten mit schätzbarem 1RM. */
  sessions: number;
  explanation: string;
}

/** Mindestzahl vergleichbarer Einheiten (mit schätzbarem 1RM), ab der ein Verlauf/Trend bewertet wird. */
export const TREND_MIN_SESSIONS = 3;

/** Schwankungsband: ±3 % geschätztes 1RM gelten als normale Tagesform. */
const NOISE = 0.03;

/**
 * Bewertet den Verlauf einer Übung über mehrere Einheiten anhand des besten geschätzten 1RM je Einheit
 * (Wiederholungen und Gewicht zusammen, RIR berücksichtigt). Unterscheidet:
 * - Fortschritt: neue Bestleistung gegenüber den letzten Einheiten.
 * - Normale Schwankung: innerhalb von ±3 % des jüngsten Bestwerts.
 * - Einzelne schwache Einheit: nur die letzte Einheit deutlich schwächer.
 * - Wiederholter Leistungsabfall: die letzten zwei Einheiten deutlich schwächer.
 * - Stagnation: ≥ 5 Einheiten, die letzten 4 ohne Bestleistung und innerhalb des Schwankungsbands.
 * - Zu wenige Daten: < 3 Einheiten mit schätzbarem 1RM (z. B. > 15 Wiederholungen).
 * Verglichen wird nur dieselbe Übung (andere Varianten/Maschinen haben eigene IDs).
 */
export function analyzeTrend(historyNewestFirst: SessionPerformance[]): TrendAnalysis {
  const series = historyNewestFirst
    .slice(0, 8)
    .map((h) => bestE1rm({ ...h, sets: h.sets.filter((x) => countsForProgression(x.type)) }))
    .filter((e): e is number => e !== null);
  return classifyTrend(series);
}

/**
 * Dieselben Regeln wie `analyzeTrend`, für eine fertige Leistungsreihe (neueste zuerst, höher = besser).
 * `unit = "reps"`: Wiederholungsleistung (Wiederholungen + RIR) bei Körpergewichts- oder unterstützten Übungen.
 */
export function classifyTrend(seriesNewestFirst: number[], unit: "e1rm" | "reps" = "e1rm"): TrendAnalysis {
  const series = seriesNewestFirst.slice(0, 8);
  const n = series.length;
  const what = unit === "reps" ? "in der Wiederholungsleistung" : "im geschätzten 1RM";
  if (n < TREND_MIN_SESSIONS)
    return {
      state: "insufficient_data",
      sessions: n,
      explanation: `Noch zu wenige vergleichbare Einheiten für eine Verlaufsbewertung (mindestens ${TREND_MIN_SESSIONS}).`,
    };
  const [last, prev, ...older] = series;
  const refAll = Math.max(prev, ...older.slice(0, 4));
  if (last > refAll * (1 + 0.005))
    return { state: "progressing", sessions: n, explanation: `Neue Bestleistung ${what} gegenüber den letzten Einheiten.` };
  const refOlder = older.length ? Math.max(...older.slice(0, 4)) : prev;
  if (last < refAll * (1 - NOISE) && prev < refOlder * (1 - NOISE))
    return { state: "declining", sessions: n, explanation: "Zwei Einheiten in Folge mehr als 3 % unter deinem jüngsten Bestwert." };
  if (last < refAll * (1 - NOISE))
    return { state: "bad_day", sessions: n, explanation: "Nur die letzte Einheit war deutlich schwächer – das ist meist Tagesform und kein Trend." };
  if (n >= 5) {
    const recentBest = Math.max(...series.slice(0, 4));
    const before = Math.max(...series.slice(4));
    if (recentBest <= before * (1 + 0.005))
      return { state: "stagnation", sessions: n, explanation: "Seit 4 Einheiten keine neue Bestleistung, Leistung innerhalb von ±3 %." };
  }
  return { state: "fluctuation", sessions: n, explanation: "Leistung innerhalb der normalen Schwankung (±3 %)." };
}

const TREND_ADVICE: Partial<Record<TrendState, string>> = {
  bad_day: " Die letzte Einheit war schwächer als üblich; ein einzelner Ausreißer ändert die Empfehlung nicht.",
  stagnation:
    " Seit mehreren Einheiten kein Fortschritt. Mehr Sätze sind nicht automatisch die Lösung: prüfe zuerst Pausen (bei schweren Sätzen 2–3 min), Schlaf und gleichbleibende Ausführung. Hält das an, helfen ein anderer Wiederholungsbereich oder eine Variante der Übung.",
  declining: " Die Leistung sinkt seit zwei Einheiten. Häufige Ursachen sind Ermüdung, wenig Schlaf oder ein Kaloriendefizit; eine leichtere Woche kann helfen.",
};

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
    if (s.reps <= 0 || !countsForRecords(s.type)) continue;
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

/**
 * Entfernt Sätze mit ungültigem Gewicht oder ungültigen Wiederholungen (negativ, Bruchteile, außerhalb
 * des Bereichs) und verwirft eine ungültige RIR-Angabe (gilt dann als unbekannt). So kann z. B. ein
 * eingetipptes „99 RIR“ nie als „viel Reserve“ gewertet werden.
 */
export function usableSets(sets: SetPerformance[]): SetPerformance[] {
  return sets
    .filter((s) => isValidSetValue("weightKg", s.weightKg) && isValidSetValue("reps", s.reps))
    .map((s) => (s.rir === null || s.rir === undefined || isValidSetValue("rir", s.rir) ? s : { ...s, rir: null }));
}

function usableHistory(history: SessionPerformance[]): SessionPerformance[] {
  return history.map((h) => ({ ...h, sets: usableSets(h.sets) })).filter((h) => h.sets.length > 0);
}

export function recommendProgression(input: ProgressionInput): ProgressionRecommendation {
  const { repMin, repMax, targetRir, targetSets } = input;
  // Grundlage: Arbeits- und Top-Sätze; Back-off- und Drop-Sätze sind bewusst leichter.
  // Sätze mit ungültigen Werten fließen nie in eine Empfehlung ein (siehe usableSets).
  const history = usableHistory(input.history)
    .map((h) => {
      const basis = h.sets.filter((s) => countsForProgression(s.type));
      return { ...h, sets: basis.length ? basis : h.sets.filter((s) => s.type !== "drop" && s.type !== "warmup") };
    })
    .filter((h) => h.sets.some((s) => s.reps > 0));
  const base: Pick<ProgressionRecommendation, "flags" | "basedOnSessions" | "engineVersion" | "trend"> = {
    flags: [] as ProgressionFlag[],
    basedOnSessions: Math.min(history.length, 3),
    engineVersion: PROGRESSION_ENGINE_VERSION,
  };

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
  const trend = analyzeTrend(history);
  base.trend = trend;
  const advice = TREND_ADVICE[trend.state] ?? "";
  // Mit vollständigen RIR-Angaben ist eine einzelne Einheit am oberen Ende aussagekräftig genug,
  // sofern die Reserve dem Ziel entsprach (nicht nur durch Grenzwiederholungen erreicht).
  const rirConfirms = rirKnown.length === atWeight.length && minRir !== null && minRir >= targetRir - 0.5;

  // 0) Startgewicht klar unpassend: Wiederholungen weit außerhalb des Zielbereichs.
  //    Statt in kleinen Stufen zu tasten, rechnet Spotter über das geschätzte 1RM auf den Zielbereich um.
  const misfit = !isBodyweight ? startWeightMisfit({ reps, weight, repMin, repMax, targetRir, incrementKg: input.incrementKg, newWeight: !prev || workingWeight(prev) !== weight }) : null;
  if (misfit) {
    return {
      ...base,
      flags,
      kind: misfit.kind,
      targets: Array.from({ length: targetSets }, () => ({ weightKg: misfit.weightKg, reps: misfit.reps })),
      reason: misfit.reason,
      confidence: "medium",
    };
  }

  // 1) Gewichtssteigerung
  if (hitTop && !flags.includes("grinding") && !isBodyweight && (trendOk || flags.includes("too_light") || rirConfirms)) {
    const newWeight = roundToIncrement(weight + input.incrementKg, input.incrementKg);
    const e1 = lastE1rm ?? estimateOneRepMax(weight, repMax) ?? weight;
    const est = clampInt(Math.floor(30 * (e1 / newWeight - 1)) - targetRir, repMin, repMax);
    return {
      ...base,
      flags,
      kind: "increase_weight",
      targets: Array.from({ length: targetSets }, () => ({ weightKg: newWeight, reps: est })),
      reason: `Du hast alle Sätze mit ${fmtKg(weight)} im oberen Bereich (${repMax} Wdh.) geschafft${
        trendOk ? " und deine Leistung ist stabil" : flags.includes("too_light") ? " mit viel Reserve" : ` mit der geplanten Reserve (RIR ${fmtNum(minRir ?? targetRir)})`
      }. Steigere auf ${fmtKg(newWeight)} (kleinste Stufe ${fmtKg(input.incrementKg)}) und starte bei ${est} Wiederholungen.`,
      confidence: (trendOk || rirConfirms) && rirKnown.length ? "high" : "medium",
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
      reason: `Oberer Wiederholungsbereich erreicht. ${why}${rirKnown.length ? "" : " Tipp: Mit RIR-Angaben kann Spotter schon nach einer Einheit steigern."}`,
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
      reason: `Zweimal in Folge unter ${repMin} Wiederholungen. Reduziere auf ${fmtKg(reduced)} und prüfe Pausenzeit, Schlaf und Gesamtermüdung.${trend.state === "declining" ? TREND_ADVICE.declining : ""}`,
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
      reason: `Letztes Mal unter ${repMin} Wiederholungen. Halte ${fmtKg(weight)} und ziele auf mindestens ${repMin} pro Satz.${advice}`,
      confidence: "medium",
    };
  }

  // 5) Im Zielbereich → Wiederholungen steigern (erst angleichen, dann steigern)
  const targetsReps = repProgression(reps, targetSets, repMax);
  const stagnationNote =
    trend.state === "stagnation" || trend.state === "declining"
      ? TREND_ADVICE[trend.state]!
      : flags.includes("stagnation")
        ? " Seit drei Einheiten keine Steigerung bei diesem Gewicht: achte auf ausreichende Pausen und Erholung. Hält das an, kann ein Übungswechsel helfen."
        : trend.state === "bad_day"
          ? TREND_ADVICE.bad_day!
          : "";
  return {
    ...base,
    flags,
    kind: "increase_reps",
    targets: targetsReps.map((r) => ({ weightKg: weight || null, reps: r })),
    reason: `Halte ${fmtKg(weight)} und ${repStepDe(reps, targetsReps)}.${stagnationNote}`,
    confidence: history.length >= 2 ? "high" : "medium",
  };
}

/** Ab so vielen Wiederholungen Abstand zum Zielbereich gilt das Gewicht als klar unpassend. */
export const MISFIT_REP_GAP = 3;

/**
 * Erkennt ein klar unpassendes Arbeitsgewicht und rechnet es über das geschätzte 1RM (Epley) um.
 * - Zu schwer: Die Mehrheit der Sätze liegt mindestens 3 Wiederholungen unter dem Bereich, und das Gewicht
 *   war neu (erste Einheit damit). Ein schlechter Tag mit bekanntem Gewicht bleibt Sache der Verlaufsbewertung.
 * - Zu leicht: Alle Sätze liegen mindestens 3 Wiederholungen über dem Bereich (unabhängig vom Verlauf).
 * Ziel ist die Mitte des Bereichs mit der geplanten Reserve; gerundet auf die kleinste Stufe.
 */
export function startWeightMisfit(p: {
  reps: number[];
  weight: number;
  repMin: number;
  repMax: number;
  targetRir: number;
  incrementKg: number;
  newWeight: boolean;
}): { kind: "reduce_weight" | "increase_weight"; weightKg: number; reps: number; reason: string } | null {
  const { reps, weight, repMin, repMax, targetRir, incrementKg } = p;
  if (!reps.length || weight <= 0 || incrementKg <= 0) return null;
  const tooHeavy = p.newWeight && reps.filter((r) => r <= repMin - MISFIT_REP_GAP).length >= Math.ceil(reps.length / 2);
  const tooLight = reps.every((r) => r >= repMax + MISFIT_REP_GAP);
  if (!tooHeavy && !tooLight) return null;
  // Vorsichtig: das niedrigste geschätzte 1RM der Sätze (müde Sätze ziehen den Wert nicht nach oben).
  const e1rm = Math.min(...reps.map((r) => weight * (1 + Math.min(r, E1RM_MAX_REPS) / 30)));
  const targetReps = Math.round((repMin + repMax) / 2);
  const raw = e1rm / (1 + (targetReps + targetRir) / 30);
  // Abrunden auf die Stufe, damit der Zielbereich sicher erreichbar ist.
  const rounded = round1(Math.floor(raw / incrementKg) * incrementKg);
  const range = `${repMin}–${repMax}`;
  const shown = reps.join("/");
  if (tooLight) {
    const next = Math.max(rounded, roundToIncrement(weight + incrementKg, incrementKg));
    return {
      kind: "increase_weight",
      weightKg: next,
      reps: targetReps,
      reason: `${shown} Wiederholungen mit ${fmtKg(weight)} liegen deutlich über dem Zielbereich ${range}. Hochgerechnet passen etwa ${fmtKg(next)} für ${targetReps} Wiederholungen mit ${fmtNum(targetRir)} in Reserve.`,
    };
  }
  const next = Math.max(incrementKg, Math.min(rounded, roundToIncrement(weight - incrementKg, incrementKg)));
  return {
    kind: "reduce_weight",
    weightKg: next,
    reps: targetReps,
    reason: `${shown} Wiederholungen mit ${fmtKg(weight)} liegen deutlich unter dem Zielbereich ${range}; das Startgewicht war zu schwer. Hochgerechnet passen etwa ${fmtKg(next)} für ${targetReps} Wiederholungen mit ${fmtNum(targetRir)} in Reserve.`,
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
    reason: `Halte ${fmt(assist)} und ${repStepDe(reps, repProgression(reps, targetSets, repMax))}.`,
    confidence: history.length >= 2 ? "high" : "medium",
  };
}

/**
 * Wiederholungsziele: schwächere Sätze an den besten Satz angleichen;
 * sind alle Sätze gleich, steigt der erste Satz um eine Wiederholung.
 * Beispiel: 10/9/8 → 10/10/9.
 */
/**
 * Beschreibt die Wiederholungssteigerung so, wie sie vorbelegt wird: „schaffe 9/8/8/8 Wiederholungen
 * (eine mehr in Satz 1)“. Vorher hieß es pauschal „in den schwächeren Sätzen“, auch wenn alle Sätze gleich waren.
 */
export function repStepDe(lastReps: number[], targets: number[]): string {
  const up = targets.flatMap((t, i) => (t > (lastReps[i] ?? lastReps[lastReps.length - 1] ?? 0) ? [i + 1] : []));
  const which = up.length === 0 || up.length === targets.length ? "" : ` (eine mehr in Satz ${up.join(", ").replace(/, (\d+)$/, " und $1")})`;
  return `schaffe ${targets.join("/")} Wiederholungen${which}`;
}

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

function fmtNum(n: number): string {
  return String(n).replace(".", ",");
}

function fmtKg(kg: number): string {
  if (kg <= 0) return "Körpergewicht";
  return `${String(kg).replace(".", ",")} kg`;
}
