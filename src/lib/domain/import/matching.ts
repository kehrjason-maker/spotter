/**
 * Zuordnung importierter Übungsnamen zur Spotter-Übungsdatenbank.
 *
 * Kombination aus
 * 1. Synonymdatenbank (Katalog-Synonyme + Import-Aliasse für typische Namen anderer Apps),
 * 2. Regeln: Equipment (Langhantel ≠ Kurzhantel ≠ Kabel …) und Varianten (Schrägbank,
 *    sitzend, einarmig, rumänisch …) müssen übereinstimmen, sonst nie automatisch,
 * 3. Ähnlichkeitssuche (Tippfehler, Plural, Komposita) auf dem „Kern“ des Namens.
 *
 * Ergebnis ist immer nachvollziehbar (`reason`). Unsichere Treffer werden nur vorgeschlagen.
 * Keine KI: importierte Texte gehen an keinen externen Dienst.
 */
import { ALL_EXERCISES, getExercise } from "../exercises/catalog";
import type { Exercise } from "../exercises/types";
import { matchScore, normalize } from "../search/fuzzy";

export type Implement = "barbell" | "dumbbell" | "ez" | "kettlebell" | "cable" | "machine" | "smith" | "band" | "bodyweight";

export const IMPLEMENT_LABELS_DE: Record<Implement, string> = {
  barbell: "Langhantel",
  dumbbell: "Kurzhantel",
  ez: "SZ-Stange",
  kettlebell: "Kettlebell",
  cable: "Kabelzug",
  machine: "Maschine",
  smith: "Multipresse",
  band: "Band",
  bodyweight: "Körpergewicht",
};

/** Mehrwort-Begriffe zuerst (werden vor der Token-Analyse ersetzt). */
const PHRASES: [RegExp, string][] = [
  [/\bhammer strength\b/g, " __machine "],
  [/\blife fitness\b/g, " __machine "],
  [/\bplate loaded\b/g, " __machine "],
  [/\bsmith machine\b/g, " __smith "],
  [/\bcable machine\b/g, " __cable "],
  [/\bresistance band\b/g, " __band "],
  [/\b(ez|sz) (bar|stange|hantel)\b/g, " __ez "],
  [/\b(single|one) (arm|leg)\b/g, " single "],
  [/\bueber (dem )?kopf\b/g, " overhead "],
  [/\bt bar\b/g, " tbar "],
];

const EQUIPMENT_TOKENS: Record<string, Implement> = {
  __machine: "machine",
  __smith: "smith",
  __cable: "cable",
  __band: "band",
  __ez: "ez",
  langhantel: "barbell",
  barbell: "barbell",
  lh: "barbell",
  bb: "barbell",
  kurzhantel: "dumbbell",
  kurzhanteln: "dumbbell",
  dumbbell: "dumbbell",
  dumbbells: "dumbbell",
  kh: "dumbbell",
  db: "dumbbell",
  sz: "ez",
  ez: "ez",
  kettlebell: "kettlebell",
  kettlebells: "kettlebell",
  kabelzug: "cable",
  kabel: "cable",
  cable: "cable",
  cables: "cable",
  seilzug: "cable",
  kabelturm: "cable",
  maschine: "machine",
  machine: "machine",
  geraet: "machine",
  technogym: "machine",
  cybex: "machine",
  nautilus: "machine",
  gym80: "machine",
  panatta: "machine",
  precor: "machine",
  hoist: "machine",
  lever: "machine",
  multipresse: "smith",
  smith: "smith",
  band: "band",
  baender: "band",
  widerstandsband: "band",
  theraband: "band",
  koerpergewicht: "bodyweight",
  eigengewicht: "bodyweight",
  bodyweight: "bodyweight",
  bw: "bodyweight",
};

/** Präfixe für deutsche Komposita („Kurzhantelrudern“ = Kurzhantel + Rudern). */
const EQUIPMENT_PREFIXES: [string, Implement][] = [
  ["kurzhantel", "dumbbell"],
  ["langhantel", "barbell"],
  ["kabelzug", "cable"],
  ["kabel", "cable"],
  ["multipresse", "smith"],
];

type Variant = string;
/** Varianten, die eine eigene Übung bedeuten. Schlüssel = normalisierter Token bzw. Präfix (mit *). */
const VARIANT_RULES: [string, Variant][] = [
  ["incline", "incline"],
  ["schraeg*", "incline"],
  ["decline", "decline"],
  ["negativ*", "decline"],
  ["seated", "seated"],
  ["sitzend*", "seated"],
  ["sitzen", "seated"],
  ["sitting", "seated"],
  ["standing", "standing"],
  ["stehend*", "standing"],
  ["lying", "lying"],
  ["liegend*", "lying"],
  ["single", "single"],
  ["unilateral", "single"],
  ["einarm*", "single"],
  ["einbein*", "single"],
  ["close", "close"],
  ["narrow", "close"],
  ["eng", "close"],
  ["enge", "close"],
  ["enges", "close"],
  ["enger", "close"],
  ["romanian", "romanian"],
  ["rumaenisch*", "romanian"],
  ["rdl", "romanian"],
  ["stiff", "stiff"],
  ["sumo", "sumo"],
  ["front*", "front"],
  ["overhead", "overhead"],
  ["reverse", "reverse"],
  ["hammer", "hammer"],
  ["hammercurls", "hammer"],
  ["hack", "hack"],
  ["hackenschmidt", "hack"],
  ["bulgarian", "bulgarian"],
  ["bulgarisch*", "bulgarian"],
  ["goblet", "goblet"],
  ["hanging", "hanging"],
  ["haengend*", "hanging"],
  ["kneeling", "kneeling"],
  ["kniend*", "kneeling"],
  ["knien", "kneeling"],
  ["preacher", "preacher"],
  ["scott*", "preacher"],
  ["spider", "spider"],
  ["concentration", "concentration"],
  ["konzentration*", "concentration"],
  ["upright", "upright"],
  ["aufrecht*", "upright"],
  ["deficit", "deficit"],
  ["assisted", "assisted"],
  ["unterstuetzt*", "assisted"],
  ["adduk*", "adduction"],
  ["adduct*", "adduction"],
  ["abduk*", "abduction"],
  ["abduct*", "abduction"],
  ["nordic", "nordic"],
  ["inverted", "inverted"],
  ["umgekehrt*", "inverted"],
  ["australian", "inverted"],
  ["kickback*", "kickback"],
];

/** Füllwörter und Griffdetails, die keine eigene Übung bedeuten. */
const NOISE = new Set([
  "mit", "with", "the", "am", "an", "der", "die", "das", "dem", "den", "auf", "im", "in", "zum", "zur", "und", "and", "on", "of", "a", "at", "von",
  "grip", "griff", "obergriff", "untergriff", "neutralgriff", "neutral", "weit", "wide", "breit", "v", "rope", "seil", "bar", "stange",
  "isolateral", "selectorized", "variation", "variante", "version",
]);
/** Griffdetails, die beim Ignorieren die Sicherheit senken (Nutzer soll prüfen). */
const GRIP_DETAIL = new Set(["obergriff", "untergriff", "neutralgriff", "neutral", "v", "rope", "seil", "grip", "griff", "weit", "wide", "breit"]);

export interface NameFeatures {
  /** Kern-Tokens ohne Equipment, Varianten, Füllwörter. */
  core: string[];
  variants: string[];
  implement: Implement | null;
  /** Wurden Griffdetails ignoriert? */
  droppedDetail: boolean;
  full: string;
}

function variantOf(token: string): { variant: Variant; rest: string } | null {
  for (const [key, v] of VARIANT_RULES) {
    if (key.endsWith("*")) {
      const p = key.slice(0, -1);
      if (token.startsWith(p)) {
        // Kompositum: „schraegbankdruecken“ = Variante + „bankdruecken“; Endungen („-iges“) fallen weg
        const rest = token.slice(p.length);
        const keep = rest.length >= 5 && !/^(isch|ig|end|e)(s|e|er|es|en|em)?$/.test(rest);
        return { variant: v, rest: keep ? rest : "" };
      }
    } else if (token === key) return { variant: v, rest: "" };
  }
  return null;
}

export function analyzeName(input: string, extraEquipment?: string | null): NameFeatures {
  let s = ` ${normalize(`${input} ${extraEquipment ?? ""}`)} `;
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  const tokens = s.split(" ").filter(Boolean);
  const core: string[] = [];
  const variants = new Set<string>();
  const implements_: Implement[] = [];
  let droppedDetail = false;
  for (const raw of tokens) {
    let t = raw;
    const eq = EQUIPMENT_TOKENS[t];
    if (eq) {
      implements_.push(eq);
      continue;
    }
    for (const [p, impl] of EQUIPMENT_PREFIXES) {
      if (t.startsWith(p) && t.length - p.length >= 4) {
        implements_.push(impl);
        t = t.slice(p.length);
        break;
      }
    }
    const v = variantOf(t);
    if (v) {
      variants.add(v.variant);
      if (v.rest) core.push(stem(v.rest));
      continue;
    }
    if (NOISE.has(t)) {
      if (GRIP_DETAIL.has(t)) droppedDetail = true;
      continue;
    }
    core.push(stem(t));
  }
  // Mehrere Equipment-Angaben: die letzte (meist „· Kabelzug“ bzw. „(Barbell)“) gewinnt
  return { core, variants: [...variants].sort(), implement: implements_.at(-1) ?? null, droppedDetail, full: normalize(input) };
}

/** Sehr einfache Stammform (Plural/Endungen), beidseitig angewendet: „Kniebeugen“ = „Kniebeuge“. */
function stem(t: string): string {
  if (t.length <= 5) return t;
  return t.replace(/(en|er|n|s|e)$/, "");
}

export function implementOf(ex: Exercise): Implement {
  const e = new Set(ex.equipment);
  if (e.has("smith_machine")) return "smith";
  if (e.has("ez_bar")) return "ez";
  if (ex.id === "inverted_row") return "bodyweight";
  if (e.has("barbell")) return "barbell";
  if (e.has("kettlebell")) return "kettlebell";
  if (e.has("dumbbell")) return "dumbbell";
  if (e.has("cable")) return "cable";
  if (e.has("band")) return "band";
  if (e.has("machine")) return "machine";
  return "bodyweight";
}

/**
 * Typische Bezeichnungen anderer Apps, die regelbasiert nicht eindeutig sind.
 * Schlüssel: normalisierter Name inkl. Equipment (wie `normalize(name + " " + equipment)`).
 */
const IMPORT_ALIASES: Record<string, string> = {
  "shoulder press dumbbell": "seated_dumbbell_press",
  "schulterpresse kurzhantel": "seated_dumbbell_press",
  "incline bench press dumbbell": "incline_dumbbell_press",
  "chest fly machine": "pec_deck",
  "butterfly maschine": "pec_deck",
  "butterfly weit maschine": "pec_deck",
  "rudern mit brustauflage weit maschine": "machine_row",
  "rudern mit brustauflage maschine": "machine_row",
  "t bar rudern mit brustauflage weit maschine": "machine_row",
  "t bar rudern mit brustauflage maschine": "machine_row",
  "hyperextensions koerpergewicht": "back_extension",
  "hyperextension koerpergewicht": "back_extension",
  "back extension bodyweight": "back_extension",
  "back extension hyperextension": "back_extension",
  "triceps pushdown": "cable_triceps_pushdown",
  "triceps rope pushdown": "cable_triceps_pushdown",
  "lat pulldown cable": "lat_pulldown",
  "squat barbell": "back_squat",
  "deadlift barbell": "deadlift",
  "bench press barbell": "barbell_bench_press",
  "bent over row barbell": "barbell_row",
  "overhead press barbell": "overhead_press",
  "pull up": "pull_up",
  "chin up": "pull_up",
  "push up": "push_up",
  "plank": "plank",
  "seated cable row v grip cable": "seated_cable_row",
  "seated row machine": "machine_row",
  "leg press machine": "leg_press",
  "crunches im knien kabelzug": "cable_crunch",
};

interface Label {
  exerciseId: string;
  text: string;
  f: NameFeatures;
  /** Enthält das Label selbst ein Equipment-Wort? */
  namesImplement: boolean;
}

let LABELS: Label[] | null = null;
function labels(): Label[] {
  if (LABELS) return LABELS;
  LABELS = ALL_EXERCISES.flatMap((ex) =>
    [ex.nameDe, ex.nameEn, ...ex.synonyms].map((text) => {
      const f = analyzeName(text);
      return { exerciseId: ex.id, text, f, namesImplement: f.implement !== null };
    }),
  );
  return LABELS;
}

export type MatchStatus = "matched" | "uncertain" | "unmatched";

export interface MatchCandidate {
  exerciseId: string;
  score: number;
  /** Ausschlussgrund für die automatische Zuordnung (Equipment/Variante weicht ab). */
  conflict: string | null;
}

export interface MatchResult {
  status: MatchStatus;
  exerciseId: string | null;
  confidence: "high" | "medium" | "low";
  reason: string;
  candidates: MatchCandidate[];
}

function sameSet(a: string[], b: string[]) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** matchScore-Wert (0–100) auf eine Kern-Ähnlichkeit abbilden. */
function scale(m: number): number {
  if (m >= 80) return 95; // exakt bzw. Präfix des ganzen Namens
  return 40 + (m / 60) * 52; // tokenweise: exakt 92, Tippfehler ~66
}

/** Ähnlichkeit zweier Kerne (0–100). */
function coreScore(input: string[], label: string[]): number {
  if (input.length === 0 && label.length === 0) return 100;
  if (input.length === 0 || label.length === 0) return 0;
  const a = input.join(" ");
  const b = label.join(" ");
  if (a === b || a.replace(/ /g, "") === b.replace(/ /g, "")) return 100;
  let best = 0;
  // Eingabe vollständig im Label (Label spezifischer)
  const fwd = matchScore(a, b);
  if (fwd > 0) best = Math.max(best, scale(fwd) - 8 * Math.max(0, label.length - input.length));
  // Label vollständig in der Eingabe (Eingabe spezifischer); kurze generische Labels zählen weniger
  const rev = matchScore(b, a);
  if (rev > 0) {
    const generic = label.length === 1 && label[0].length < 8;
    best = Math.max(best, scale(rev) - (generic ? 20 : 4) - 8 * Math.max(0, input.length - label.length));
  }
  return Math.max(0, Math.min(100, Math.round(best)));
}

const VARIANT_LABELS_DE: Record<string, string> = {
  incline: "Schrägbank",
  decline: "Negativbank",
  seated: "sitzend",
  standing: "stehend",
  lying: "liegend",
  single: "einarmig/einbeinig",
  close: "eng",
  romanian: "rumänisch",
  overhead: "über Kopf",
  reverse: "reverse",
  hammer: "Hammergriff",
  kneeling: "kniend",
  hanging: "hängend",
  assisted: "unterstützt",
  adduction: "Adduktion",
  abduction: "Abduktion",
};
function variantText(v: string[]) {
  return v.length ? v.map((x) => VARIANT_LABELS_DE[x] ?? x).join(", ") : "Grundform";
}

/**
 * Ordnet einen Namen zu. `equipment` = separate Equipment-Angabe der Quelle (z. B. „Multipresse“).
 */
export function matchExercise(name: string, equipment?: string | null): MatchResult {
  const input = analyzeName(name, equipment);
  const aliasKey = normalize(`${name} ${equipment ?? ""}`);
  const alias = IMPORT_ALIASES[aliasKey];
  if (alias && getExercise(alias)) {
    return { status: "matched", exerciseId: alias, confidence: "high", reason: "Bekannte Bezeichnung (Synonymdatenbank)", candidates: [{ exerciseId: alias, score: 100, conflict: null }] };
  }

  const best = new Map<string, MatchCandidate & { exact: boolean }>();
  for (const l of labels()) {
    const exact = l.f.full === input.full && !equipment;
    let score = exact ? 100 : coreScore(input.core, l.f.core);
    if (score === 0) continue;
    let conflict: string | null = null;
    const ex = getExercise(l.exerciseId)!;
    const impl = implementOf(ex);
    if (!exact) {
      if (!sameSet(input.variants, l.f.variants)) {
        conflict = `Variante weicht ab (${variantText(input.variants)} ≠ ${variantText(l.f.variants)})`;
        score -= 25;
      }
      if (input.implement && input.implement !== impl) {
        conflict = `Equipment weicht ab (${IMPLEMENT_LABELS_DE[input.implement]} ≠ ${IMPLEMENT_LABELS_DE[impl]})`;
        score -= 30;
      } else if (!input.implement && l.namesImplement) {
        // „Bench Press“ soll nicht gleich stark auf „Dumbbell Bench Press“ passen
        score -= 15;
      }
      if (input.droppedDetail) score -= 4;
      if (ex.source) {
        // Bibliotheksübungen: bei Gleichstand gewinnt die gepflegte Kernübung; spezifischere Varianten
        // (Griff, Ketten, Bänder …), die in der Eingabe nicht vorkommen, zählen deutlich weniger.
        score -= 3;
        if (l.f.droppedDetail && !input.droppedDetail) score -= 12;
        const words = (t: string) => t.split(" ").filter(Boolean).length;
        const extra = Math.max(words(l.f.full) - words(input.full), l.f.core.length - input.core.length);
        if (extra > 0) score -= Math.min(20, 6 * extra);
      }
    }
    const prev = best.get(l.exerciseId);
    const cand = { exerciseId: l.exerciseId, score: Math.max(0, score), conflict, exact };
    if (!prev || rank(cand) > rank(prev)) best.set(l.exerciseId, cand);
  }
  const sorted = [...best.values()].sort((a, b) => rank(b) - rank(a));
  const candidates = sorted.slice(0, 5).map(({ exerciseId, score, conflict }) => ({ exerciseId, score, conflict }));
  const eligible = sorted.filter((c) => !c.conflict);
  const top = eligible[0];
  const second = eligible[1];
  if (top) {
    const margin = top.score - (second?.score ?? 0);
    if (top.exact) return { status: "matched", exerciseId: top.exerciseId, confidence: "high", reason: "Name stimmt exakt überein", candidates };
    if (top.score >= 90 && margin >= 10)
      return { status: "matched", exerciseId: top.exerciseId, confidence: "high", reason: "Name, Equipment und Variante stimmen überein", candidates };
    if (top.score >= 70 && margin >= 10)
      return {
        status: "matched",
        exerciseId: top.exerciseId,
        confidence: "medium",
        reason: input.droppedDetail ? "Ähnlicher Name, Griffdetail nicht unterschieden – bitte prüfen" : "Ähnlicher Name – bitte prüfen",
        candidates,
      };
    if (top.score >= 55)
      return { status: "uncertain", exerciseId: null, confidence: "low", reason: "Mehrere mögliche Übungen – bitte auswählen", candidates };
  }
  return {
    status: "unmatched",
    exerciseId: null,
    confidence: "low",
    reason: candidates.length ? "Keine eindeutige Entsprechung in Spotter – Vorschläge prüfen" : "Keine passende Übung in Spotter gefunden",
    candidates,
  };
}

function rank(c: { score: number; conflict: string | null }) {
  return c.score + (c.conflict ? 0 : 0.5);
}
