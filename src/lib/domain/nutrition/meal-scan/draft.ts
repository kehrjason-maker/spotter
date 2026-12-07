/**
 * Mahlzeit aus einem Foto als bearbeitbarer Entwurf.
 *
 * Grundsätze:
 * - Nährwerte entstehen nur hier, deterministisch aus Referenzdaten × Menge (Nutrition Engine).
 * - Mengen aus dem Foto sind Schätzungen mit Bereich; eine vom Nutzer eingegebene Menge gilt exakt.
 * - Bestandteile ohne Nährwertquelle zählen nicht mit und werden als „unbekannt“ ausgewiesen.
 * - Der Gesamtbereich ist eine Plausibilitätsspanne, keine statistische Garantie.
 */
import { normalize } from "@/lib/domain/search/fuzzy";
import { ENTRY_LIMITS, entryFromFood, type DiaryEntry, type EntryNutrients, type FoodItem, type MealSlot } from "../diary";
import { nutrientsForAmount, sumNutrients, type NutrientValues } from "../nutrients";
import type { CollectionItem } from "../collections";
import type { Identification, ScanLabel, ScanQuestion, ScanResult, Visibility } from "./schema";
import { isAddedFatReference, isDrinkReference, referenceFood } from "./references";

export type MatchSource = "reference" | "database" | "barcode" | "label" | "user" | "none";

export interface DraftItem {
  key: string;
  /** Was die KI erkannt hat (bleibt als Hinweis, auch wenn das Lebensmittel getauscht wird). */
  detectedName: string;
  food: FoodItem | null;
  match: MatchSource;
  /** Referenz-ID (USDA), wenn das Lebensmittel aus dem Katalog stammt. */
  referenceId: number | null;
  grams: number;
  low: number;
  high: number;
  /** Menge vom Nutzer festgelegt: kein Schätzbereich mehr. */
  exact: boolean;
  /** Ursprüngliche KI-Schätzung (für Lernhinweise, unverändert). */
  aiGrams: number | null;
  identification: Identification;
  visibility: Visibility;
  reasoning: string | null;
  origin: "ai" | "user" | "question";
}

export type AppliedEffect =
  | null
  | { type: "add"; key: string }
  | { type: "replace"; key: string; previous: Pick<DraftItem, "food" | "match" | "referenceId"> }
  | { type: "scale"; key: string; factor: number };

export interface DraftQuestion extends ScanQuestion {
  /** Gewählte Antwort (Index) oder null = offen. */
  answer: number | null;
  /** Wirkung der Antwort, damit eine andere Antwort sie zurücknehmen kann. */
  applied?: AppliedEffect;
}

export interface MealDraft {
  mealName: string;
  items: DraftItem[];
  questions: DraftQuestion[];
  notes: string[];
}

/** Ergebnis der Lebensmittelzuordnung auf dem Server (Datenbank, Barcode), je Bestandteil. */
export interface ResolvedFood {
  food: FoodItem;
  match: Exclude<MatchSource, "none" | "user">;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const clampG = (g: number) => Math.min(ENTRY_LIMITS.maxAmountG, Math.max(0.1, r1(g)));

export function labelFood(label: ScanLabel, name: string, brand: string | null): FoodItem {
  return {
    id: null,
    name,
    brand,
    barcode: null,
    basis: label.basis,
    per100: { kcal: label.kcal, proteinG: label.proteinG, carbsG: label.carbsG, fatG: label.fatG, fiberG: label.fiberG, sugarG: null, saturatedFatG: null, saltG: null },
    portions: [],
    source: "user",
    quality: "unverified",
  };
}

/**
 * Baut den Entwurf. Reihenfolge der Nährwertquelle je Bestandteil:
 * Serverzuordnung (Barcode/Datenbank) → Referenzkatalog → abgelesenes Etikett → keine.
 */
export function buildDraft(scan: ScanResult, resolved: (ResolvedFood | null)[], key: () => string): MealDraft {
  const items: DraftItem[] = scan.items.map((it, i) => {
    const server = resolved[i] ?? null;
    const ref = it.referenceId !== null ? referenceFood(it.referenceId) : null;
    const label = it.packaged?.label ? labelFood(it.packaged.label, it.packaged.product ?? it.name, it.packaged.brand) : null;
    const food = server?.food ?? ref ?? label;
    const match: MatchSource = server ? server.match : ref ? "reference" : label ? "label" : "none";
    return {
      key: key(),
      detectedName: it.name,
      food,
      match,
      referenceId: match === "reference" ? it.referenceId : null,
      grams: it.grams,
      low: it.gramsLow,
      high: it.gramsHigh,
      exact: false,
      aiGrams: it.grams,
      identification: it.identification,
      visibility: it.visibility,
      reasoning: it.reasoning || null,
      origin: "ai",
    };
  });
  return { mealName: scan.mealName, items, questions: scan.questions.map((q) => ({ ...q, answer: null })), notes: scan.notes };
}

export function itemNutrients(it: Pick<DraftItem, "food" | "grams">): NutrientValues | null {
  return it.food ? nutrientsForAmount(it.food.per100, it.grams) : null;
}

function kcalAt(food: FoodItem | null, grams: number): number | null {
  if (!food || food.per100.kcal === null) return null;
  return (food.per100.kcal * grams) / 100;
}

export interface Uncertainty {
  label: string;
  /** Breite des Beitrags zur Spanne in kcal. */
  kcal: number;
}

export interface MealSummary {
  nutrients: EntryNutrients;
  /** Je Nährwert: Anzahl Bestandteile ohne Wert (nicht in der Summe). */
  missing: Record<keyof EntryNutrients, number>;
  kcal: number;
  low: number;
  high: number;
  /** Spanne anzeigen? Nur, wenn sie relevant ist (mindestens 60 kcal oder 10 %). */
  showRange: boolean;
  biggest: Uncertainty | null;
  /** Bestandteile ohne Nährwertquelle. */
  unknown: DraftItem[];
}

const round10 = (n: number) => Math.round(n / 10) * 10;

/**
 * Summen und Plausibilitätsspanne.
 * Spanne je Bestandteil aus seinem Mengenbereich; Bestandteile gelten als unabhängig geschätzt
 * (Wurzel aus der Summe der Quadrate). Offene Rückfragen erweitern die Spanne um die größte
 * mögliche Änderung ihrer Antworten (linear, weil sie verdeckte Zutaten betreffen).
 */
export function summarize(d: MealDraft): MealSummary {
  const values = d.items.map(itemNutrients);
  const t = sumNutrients(values.filter((v): v is NutrientValues => v !== null));
  const unknown = d.items.filter((it) => !it.food);
  const nutrients: EntryNutrients = { kcal: t.totals.kcal, proteinG: r1(t.totals.proteinG), carbsG: r1(t.totals.carbsG), fatG: r1(t.totals.fatG), fiberG: r1(t.totals.fiberG) };
  const missing = {
    kcal: t.missing.kcal + unknown.length,
    proteinG: t.missing.proteinG + unknown.length,
    carbsG: t.missing.carbsG + unknown.length,
    fatG: t.missing.fatG + unknown.length,
    fiberG: t.missing.fiberG + unknown.length,
  };
  let down2 = 0;
  let up2 = 0;
  const spans: Uncertainty[] = [];
  for (const it of d.items) {
    if (it.exact) continue;
    const mid = kcalAt(it.food, it.grams);
    if (mid === null) continue;
    const lo = mid - (kcalAt(it.food, it.low) ?? mid);
    const hi = (kcalAt(it.food, it.high) ?? mid) - mid;
    down2 += lo * lo;
    up2 += hi * hi;
    spans.push({ label: `Menge: ${it.food?.name ?? it.detectedName}`, kcal: lo + hi });
  }
  let down = Math.sqrt(down2);
  let up = Math.sqrt(up2);
  d.questions.forEach((q, qi) => {
    if (q.answer !== null) return;
    const deltas = q.options.map((o) => optionDelta(d, qi, o.effect));
    const plus = Math.max(0, ...deltas);
    const minus = Math.max(0, ...deltas.map((x) => -x));
    up += plus;
    down += minus;
    if (plus + minus > 0) spans.push({ label: q.question, kcal: plus + minus });
  });
  const kcal = nutrients.kcal ?? 0;
  const low = Math.max(0, round10(kcal - down));
  const high = round10(kcal + up);
  const width = high - low;
  const biggest = spans.sort((a, b) => b.kcal - a.kcal)[0] ?? null;
  return { nutrients, missing, kcal, low, high, showRange: width >= 60 || (kcal > 0 && width / kcal >= 0.1), biggest: biggest && biggest.kcal >= 15 ? biggest : null, unknown };
}

function optionDelta(d: MealDraft, qi: number, e: ScanQuestion["options"][number]["effect"]): number {
  const q = d.questions[qi];
  const it = q.itemIndex !== null ? d.items[q.itemIndex] : undefined;
  if (e.type === "add") return kcalAt(referenceFood(e.referenceId), e.grams) ?? 0;
  if (e.type === "replace" && it) return (kcalAt(referenceFood(e.referenceId), it.grams) ?? 0) - (kcalAt(it.food, it.grams) ?? 0);
  if (e.type === "scale" && it) return (kcalAt(it.food, it.grams * e.factor) ?? 0) - (kcalAt(it.food, it.grams) ?? 0);
  return 0;
}

// ───────────────────────── Bearbeiten ─────────────────────────

const update = (d: MealDraft, key: string, f: (it: DraftItem) => DraftItem): MealDraft => ({ ...d, items: d.items.map((it) => (it.key === key ? f(it) : it)) });

/** Menge festlegen. `exact` = vom Nutzer eingegeben (Waage, Packung): kein Schätzbereich mehr. */
export function setAmount(d: MealDraft, key: string, grams: number, exact = true): MealDraft {
  if (!Number.isFinite(grams) || grams <= 0) throw new Error("Bitte eine Menge größer als 0 eingeben.");
  if (grams > ENTRY_LIMITS.maxAmountG) throw new Error(`Höchstens ${ENTRY_LIMITS.maxAmountG} g je Bestandteil.`);
  return update(d, key, (it) => {
    const g = clampG(grams);
    if (exact) return { ...it, grams: g, low: g, high: g, exact: true };
    // Portionswahl (klein/mittel/groß) innerhalb des Schätzbereichs: Bereich bleibt.
    return { ...it, grams: g, low: Math.min(it.low, g), high: Math.max(it.high, g) };
  });
}

/** Menge mit Faktor ändern („nur die Hälfte gegessen“). Der Bereich wird mitskaliert. */
export function scaleItem(d: MealDraft, key: string, factor: number): MealDraft {
  if (!Number.isFinite(factor) || factor <= 0) throw new Error("Ungültiger Faktor.");
  return update(d, key, (it) => ({ ...it, grams: clampG(it.grams * factor), low: clampG(it.low * factor), high: clampG(it.high * factor) }));
}

export function removeItem(d: MealDraft, key: string): MealDraft {
  return { ...d, items: d.items.filter((it) => it.key !== key), questions: reindexQuestions(d, key) };
}

function reindexQuestions(d: MealDraft, removedKey: string): DraftQuestion[] {
  const idx = d.items.findIndex((it) => it.key === removedKey);
  if (idx < 0) return d.questions;
  return d.questions
    .filter((q) => q.itemIndex !== idx)
    .map((q) => ({ ...q, itemIndex: q.itemIndex !== null && q.itemIndex > idx ? q.itemIndex - 1 : q.itemIndex }));
}

/** Lebensmittel austauschen (Menge bleibt). Nutzerwahl gilt als sicher identifiziert. */
export function replaceFood(d: MealDraft, key: string, food: FoodItem, referenceId: number | null = null): MealDraft {
  return update(d, key, (it) => ({ ...it, food, match: referenceId !== null ? "reference" : "user", referenceId, identification: "certain" }));
}

export function addItem(d: MealDraft, food: FoodItem, grams: number, key: string, opts: { referenceId?: number | null; origin?: DraftItem["origin"]; exact?: boolean } = {}): MealDraft {
  if (!Number.isFinite(grams) || grams <= 0) throw new Error("Bitte eine Menge größer als 0 eingeben.");
  const g = clampG(grams);
  const item: DraftItem = {
    key,
    detectedName: food.name,
    food,
    match: opts.referenceId ? "reference" : "user",
    referenceId: opts.referenceId ?? null,
    grams: g,
    low: g,
    high: g,
    exact: opts.exact ?? true,
    aiGrams: null,
    identification: "certain",
    visibility: "visible",
    reasoning: null,
    origin: opts.origin ?? "user",
  };
  return { ...d, items: [...d.items, item] };
}

/**
 * Rückfrage beantworten. Eine erneute Antwort nimmt die Wirkung der vorherigen zurück
 * (hinzugefügte Zutat entfernen, Austausch/Skalierung rückgängig).
 */
export function answerQuestion(d: MealDraft, qi: number, oi: number, key: () => string): MealDraft {
  const q = d.questions[qi];
  if (!q || !q.options[oi]) return d;
  let next = undoAnswer(d, qi);
  const e = q.options[oi].effect;
  const target = q.itemIndex !== null ? next.items[q.itemIndex] : undefined;
  let applied: AppliedEffect = null;
  if (e.type === "add") {
    const food = referenceFood(e.referenceId);
    if (food) {
      const k = key();
      next = addItem(next, food, e.grams, k, { referenceId: e.referenceId, origin: "question", exact: false });
      // Verdeckte Zutaten: Menge bleibt eine Schätzung (±50 %).
      next = update(next, k, (it) => ({ ...it, low: r1(e.grams * 0.5), high: r1(e.grams * 1.5) }));
      applied = { type: "add", key: k };
    }
  } else if (e.type === "replace" && target) {
    const food = referenceFood(e.referenceId);
    if (food) {
      applied = { type: "replace", key: target.key, previous: { food: target.food, match: target.match, referenceId: target.referenceId } };
      next = replaceFood(next, target.key, food, e.referenceId);
    }
  } else if (e.type === "scale" && target) {
    applied = { type: "scale", key: target.key, factor: e.factor };
    next = scaleItem(next, target.key, e.factor);
  }
  return { ...next, questions: next.questions.map((x, i) => (i === qi ? { ...x, answer: oi, applied } : x)) };
}

function undoAnswer(d: MealDraft, qi: number): MealDraft {
  const a = d.questions[qi]?.applied;
  if (!a) return d;
  let next: MealDraft = d;
  if (a.type === "add") next = { ...d, items: d.items.filter((it) => it.key !== a.key) };
  else if (a.type === "replace") next = update(d, a.key, (it) => ({ ...it, ...a.previous }));
  else if (a.type === "scale") next = scaleItem(d, a.key, 1 / a.factor);
  return { ...next, questions: next.questions.map((x, i) => (i === qi ? { ...x, answer: null, applied: null } : x)) };
}

/** Portionswahl bei unsicheren Mengen: Klein/Mittel/Groß aus dem Schätzbereich. */
export function portionChoices(it: DraftItem): { label: "Klein" | "Mittel" | "Groß"; grams: number }[] {
  if (it.exact || it.high - it.low < Math.max(10, it.grams * 0.2)) return [];
  const mid = it.aiGrams !== null && it.aiGrams >= it.low && it.aiGrams <= it.high ? it.aiGrams : r1((it.low + it.high) / 2);
  return [
    { label: "Klein", grams: it.low },
    { label: "Mittel", grams: mid },
    { label: "Groß", grams: it.high },
  ];
}

// ───────────────────────── Speichern ─────────────────────────

/** Was vor dem Speichern noch fehlt (Bestandteile ohne Nährwerte). Leer = speicherbar. */
export function saveBlockers(d: MealDraft): string[] {
  if (!d.items.length) return ["Die Mahlzeit hat keine Bestandteile."];
  return d.items.filter((it) => !it.food).map((it) => `Für „${it.detectedName}“ fehlen Nährwerte. Bitte ein Lebensmittel wählen oder entfernen.`);
}

/** Jeder Bestandteil wird ein eigener Tagebucheintrag (später einzeln änderbar). */
export function toDiaryEntries(d: MealDraft, meta: { date: string; slot: MealSlot; label?: string | null; now: string; id: () => string }): DiaryEntry[] {
  if (saveBlockers(d).length) throw new Error(saveBlockers(d)[0]);
  return d.items.map((it) => entryFromFood(it.food!, { quantity: it.grams, portion: null }, { id: meta.id(), date: meta.date, slot: meta.slot, label: meta.label ?? null, now: meta.now }));
}

export function toCollectionItems(d: MealDraft): CollectionItem[] {
  return toDiaryEntries(d, { date: "2000-01-01", slot: "snack", now: new Date(0).toISOString(), id: () => "x" }).map((e) => ({
    foodId: e.foodId,
    name: e.name,
    amountG: e.amountG,
    quantity: null,
    portionLabel: null,
    nutrients: e.nutrients,
  }));
}

/** Kompakter Stand für Protokoll und Lernhinweise (ohne Bild, ohne Nährwerte pro 100 g). */
export function finalSnapshot(d: MealDraft): { name: string; referenceId: number | null; grams: number; aiGrams: number | null; origin: DraftItem["origin"]; match: MatchSource }[] {
  return d.items.map((it) => ({ name: it.food?.name ?? it.detectedName, referenceId: it.referenceId, grams: it.grams, aiGrams: it.aiGrams, origin: it.origin, match: it.match }));
}

// ───────────────────────── Zuordnung von Namen ─────────────────────────

/** Findet den Bestandteil, den ein Begriff meint („Reis“, „das Hähnchen“, „Getränk“). */
export function findItem(d: MealDraft, target: string | null): DraftItem | null {
  if (!d.items.length) return null;
  if (target === null) return d.items.length === 1 ? d.items[0] : null;
  const t = normalize(target).replace(/\b(der|die|das|den|dem|vom|von|mein|meine|meinen)\b/g, " ").trim();
  if (!t) return null;
  if (/^(getraenk|drink|trinken)/.test(t)) return d.items.find((it) => isDrinkReference(it.referenceId)) ?? null;
  if (/^(oel|fett|bratoel|butter)$/.test(t)) return d.items.find((it) => isAddedFatReference(it.referenceId)) ?? null;
  let best: { it: DraftItem; score: number } | null = null;
  for (const it of d.items) {
    const words = normalize(`${it.food?.name ?? ""} ${it.detectedName}`).split(" ");
    let score = 0;
    for (const q of t.split(" ")) {
      if (q.length < 3) continue;
      for (const w of words) {
        let lcp = 0;
        while (lcp < q.length && lcp < w.length && q[lcp] === w[lcp]) lcp++;
        if (lcp === q.length || lcp >= 4) score = Math.max(score, lcp);
      }
    }
    if (score > 0 && (!best || score > best.score)) best = { it, score };
  }
  return best?.it ?? null;
}
