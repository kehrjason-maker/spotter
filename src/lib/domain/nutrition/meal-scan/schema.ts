/**
 * Datenvertrag zwischen KI-Bildanalyse und Spotter.
 *
 * Die KI identifiziert Lebensmittel und schätzt Mengen. Sie liefert KEINE Nährwerte (Ausnahme:
 * vom Etikett abgelesene Werte verpackter Produkte). Nährwerte berechnet ausschließlich die
 * Nutrition Engine aus Referenzdaten und Mengen.
 *
 * `aiScanSchema` ist bewusst schlicht (ohne Zahlengrenzen), damit es als strukturierte Ausgabe
 * an den Anbieter gehen kann. Die eigentliche Prüfung macht `sanitizeScan` auf dem Server.
 */
import { z } from "zod";

export const IDENTIFICATION = ["certain", "likely", "uncertain"] as const;
export type Identification = (typeof IDENTIFICATION)[number];
export const VISIBILITY = ["visible", "partly_visible", "assumed"] as const;
export type Visibility = (typeof VISIBILITY)[number];
export const IMAGE_ISSUES = ["none", "dark", "blurry", "partly_covered", "too_far", "no_food"] as const;
export type ImageIssue = (typeof IMAGE_ISSUES)[number];

const labelSchema = z.object({
  basis: z.enum(["100g", "100ml"]),
  kcal: z.number().nullable(),
  proteinG: z.number().nullable(),
  carbsG: z.number().nullable(),
  fatG: z.number().nullable(),
  fiberG: z.number().nullable(),
});

export const aiItemSchema = z.object({
  /** Deutscher Anzeigename mit Zubereitung, z. B. „Hähnchenbrust, gebraten“. */
  name: z.string(),
  /** ID aus dem Referenzkatalog (USDA-fdcId) oder null. */
  referenceId: z.number().int().nullable(),
  /** Deutscher Suchbegriff für die Datenbank, wenn kein Katalogeintrag passt. */
  searchTerm: z.string().nullable(),
  identification: z.enum(IDENTIFICATION),
  visibility: z.enum(VISIBILITY),
  grams: z.number(),
  gramsLow: z.number(),
  gramsHigh: z.number(),
  /** Kurze Begründung der Mengenschätzung (Tellergröße, Referenzobjekt, Packungsangabe). */
  portionReasoning: z.string(),
  packaged: z
    .object({
      brand: z.string().nullable(),
      product: z.string().nullable(),
      barcode: z.string().nullable(),
      /** Nur wenn die Nährwerttabelle im Bild lesbar ist. */
      label: labelSchema.nullable(),
    })
    .nullable(),
});

export const EFFECT_TYPES = ["none", "add", "replace", "scale"] as const;
export const aiQuestionSchema = z.object({
  question: z.string(),
  /** Bezug auf einen Bestandteil (Index in items) oder null. */
  itemIndex: z.number().int().nullable(),
  options: z.array(
    z.object({
      label: z.string(),
      effect: z.object({
        type: z.enum(EFFECT_TYPES),
        referenceId: z.number().int().nullable(),
        grams: z.number().nullable(),
        factor: z.number().nullable(),
      }),
    }),
  ),
});

export const aiScanSchema = z.object({
  isFood: z.boolean(),
  imageIssue: z.enum(IMAGE_ISSUES),
  mealName: z.string(),
  items: z.array(aiItemSchema),
  questions: z.array(aiQuestionSchema),
  notes: z.array(z.string()),
});
export type AiScan = z.infer<typeof aiScanSchema>;

/** Korrektur in natürlicher Sprache, von der KI in Operationen übersetzt (gleiches Format wie der lokale Parser). */
export const aiCorrectionSchema = z.object({
  ops: z.array(
    z.object({
      op: z.enum(["set_amount", "scale", "remove", "replace", "add"]),
      /** Name des betroffenen Bestandteils (wie in der Liste) oder null für die ganze Mahlzeit. */
      target: z.string().nullable(),
      grams: z.number().nullable(),
      factor: z.number().nullable(),
      /** Neues Lebensmittel (replace/add) als deutscher Begriff. */
      term: z.string().nullable(),
      referenceId: z.number().int().nullable(),
    }),
  ),
  understood: z.boolean(),
});
export type AiCorrection = z.infer<typeof aiCorrectionSchema>;

// ───────────────────────── Geprüfte Form ─────────────────────────

export const SCAN_LIMITS = { maxItems: 20, maxQuestions: 3, maxOptions: 4, maxGrams: 3000, maxText: 160 } as const;

export interface ScanLabel {
  basis: "100g" | "100ml";
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;
}

export interface ScanItem {
  name: string;
  referenceId: number | null;
  searchTerm: string | null;
  identification: Identification;
  visibility: Visibility;
  grams: number;
  gramsLow: number;
  gramsHigh: number;
  reasoning: string;
  packaged: { brand: string | null; product: string | null; barcode: string | null; label: ScanLabel | null } | null;
}

export interface ScanQuestionOption {
  label: string;
  effect: { type: "none" } | { type: "add"; referenceId: number; grams: number } | { type: "replace"; referenceId: number } | { type: "scale"; factor: number };
}

export interface ScanQuestion {
  question: string;
  itemIndex: number | null;
  options: ScanQuestionOption[];
}

export interface ScanResult {
  isFood: boolean;
  imageIssue: ImageIssue;
  mealName: string;
  items: ScanItem[];
  questions: ScanQuestion[];
  notes: string[];
}

const text = (s: string, max: number = SCAN_LIMITS.maxText) => s.replace(/\s+/g, " ").trim().slice(0, max);
const finite = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);
const r1 = (n: number) => Math.round(n * 10) / 10;

function cleanLabel(l: z.infer<typeof labelSchema> | null): ScanLabel | null {
  if (!l) return null;
  const v = (n: number | null, max: number) => (finite(n) && n >= 0 && n <= max ? r1(n) : null);
  const out: ScanLabel = { basis: l.basis, kcal: v(l.kcal, 950), proteinG: v(l.proteinG, 100), carbsG: v(l.carbsG, 100), fatG: v(l.fatG, 100), fiberG: v(l.fiberG, 100) };
  // Ein Etikett ohne Kalorien oder mit unmöglichen Summen wird nicht übernommen.
  if (out.kcal === null) return null;
  if ((out.proteinG ?? 0) + (out.carbsG ?? 0) + (out.fatG ?? 0) > 100) return null;
  return out;
}

/**
 * Prüft und begrenzt die Antwort des Modells. Unbekannte Referenz-IDs werden verworfen (nie geraten),
 * Mengen auf plausible Bereiche gebracht (untere ≤ Schätzung ≤ obere Grenze).
 * Gibt null zurück, wenn die Antwort nicht dem Vertrag entspricht.
 */
export function sanitizeScan(raw: unknown, knownReference: (id: number) => boolean): ScanResult | null {
  const parsed = aiScanSchema.safeParse(raw);
  if (!parsed.success) return null;
  const s = parsed.data;
  const items: ScanItem[] = [];
  for (const it of s.items.slice(0, SCAN_LIMITS.maxItems)) {
    const name = text(it.name, 80);
    if (!name || !finite(it.grams) || it.grams <= 0) continue;
    const grams = Math.min(SCAN_LIMITS.maxGrams, r1(it.grams));
    const lowRaw = finite(it.gramsLow) && it.gramsLow > 0 ? it.gramsLow : grams;
    const highRaw = finite(it.gramsHigh) && it.gramsHigh > 0 ? it.gramsHigh : grams;
    const barcode = it.packaged?.barcode?.replace(/\D/g, "") ?? "";
    items.push({
      name,
      referenceId: it.referenceId !== null && knownReference(it.referenceId) ? it.referenceId : null,
      searchTerm: it.searchTerm ? text(it.searchTerm, 80) || null : null,
      identification: it.identification,
      visibility: it.visibility,
      grams,
      gramsLow: r1(Math.min(grams, Math.max(1, lowRaw))),
      gramsHigh: r1(Math.min(SCAN_LIMITS.maxGrams, Math.max(grams, highRaw))),
      reasoning: text(it.portionReasoning),
      packaged: it.packaged
        ? {
            brand: it.packaged.brand ? text(it.packaged.brand, 60) || null : null,
            product: it.packaged.product ? text(it.packaged.product, 80) || null : null,
            barcode: /^\d{8}$|^\d{12,14}$/.test(barcode) ? barcode : null,
            label: cleanLabel(it.packaged.label),
          }
        : null,
    });
  }
  const questions: ScanQuestion[] = [];
  for (const q of s.questions) {
    if (questions.length >= SCAN_LIMITS.maxQuestions) break;
    const question = text(q.question, 120);
    const itemIndex = q.itemIndex !== null && q.itemIndex >= 0 && q.itemIndex < items.length ? q.itemIndex : null;
    const options: ScanQuestionOption[] = [];
    for (const o of q.options.slice(0, SCAN_LIMITS.maxOptions)) {
      const label = text(o.label, 60);
      if (!label) continue;
      const e = o.effect;
      if (e.type === "none") options.push({ label, effect: { type: "none" } });
      else if (e.type === "add" && e.referenceId !== null && knownReference(e.referenceId) && finite(e.grams) && e.grams > 0 && e.grams <= 500)
        options.push({ label, effect: { type: "add", referenceId: e.referenceId, grams: r1(e.grams) } });
      else if (e.type === "replace" && itemIndex !== null && e.referenceId !== null && knownReference(e.referenceId))
        options.push({ label, effect: { type: "replace", referenceId: e.referenceId } });
      else if (e.type === "scale" && itemIndex !== null && finite(e.factor) && e.factor > 0 && e.factor <= 4) options.push({ label, effect: { type: "scale", factor: Math.round(e.factor * 100) / 100 } });
    }
    // Eine Rückfrage braucht mindestens zwei sinnvolle Antworten.
    if (question && options.length >= 2) questions.push({ question, itemIndex, options });
  }
  return {
    isFood: s.isFood,
    imageIssue: s.imageIssue,
    mealName: text(s.mealName, 80) || "Mahlzeit",
    items,
    questions,
    notes: s.notes.map((n) => text(n)).filter(Boolean).slice(0, 4),
  };
}

export interface CorrectionOp {
  op: "set_amount" | "scale" | "remove" | "replace" | "add";
  target: string | null;
  grams?: number;
  factor?: number;
  term?: string;
  referenceId?: number | null;
  /** Mengenangabe in Haushaltsmaßen (nur „add“), z. B. 1 EL. */
  measure?: { quantity: number; unit: "EL" | "TL" | "Stück" | "Scheibe" | "Portion" };
}

/** Prüft die KI-Übersetzung einer Korrektur und bringt sie in das Format des lokalen Parsers. */
export function sanitizeCorrection(raw: unknown, knownReference: (id: number) => boolean): CorrectionOp[] | null {
  const parsed = aiCorrectionSchema.safeParse(raw);
  if (!parsed.success || !parsed.data.understood) return null;
  const ops: CorrectionOp[] = [];
  for (const o of parsed.data.ops.slice(0, 6)) {
    const target = o.target ? text(o.target, 80) || null : null;
    const ref = o.referenceId !== null && knownReference(o.referenceId) ? o.referenceId : null;
    const term = o.term ? text(o.term, 80) || undefined : undefined;
    if (o.op === "set_amount" && finite(o.grams) && o.grams > 0 && o.grams <= SCAN_LIMITS.maxGrams) ops.push({ op: "set_amount", target, grams: r1(o.grams) });
    else if (o.op === "scale" && finite(o.factor) && o.factor > 0 && o.factor <= 4) ops.push({ op: "scale", target, factor: o.factor });
    else if (o.op === "remove" && target) ops.push({ op: "remove", target });
    else if (o.op === "replace" && (term || ref !== null)) ops.push({ op: "replace", target, term, referenceId: ref });
    else if (o.op === "add" && (term || ref !== null)) ops.push({ op: "add", target: null, term, referenceId: ref, grams: finite(o.grams) && o.grams > 0 && o.grams <= 1000 ? r1(o.grams) : undefined });
  }
  return ops.length ? ops : null;
}
