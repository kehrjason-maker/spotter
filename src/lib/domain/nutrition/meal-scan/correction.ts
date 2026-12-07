/**
 * Korrekturen in natürlicher Sprache („Das sind 200 g Reis.“, „Ich habe nur die Hälfte gegessen.“).
 *
 * Zuerst versucht ein lokaler Parser die häufigen Muster – ohne KI-Anfrage, sofort und kostenlos.
 * Nur was er nicht versteht, geht an die KI, die dieselben Operationen liefert. Ausgeführt werden
 * die Operationen immer hier; Nährwerte berechnet danach die Nutrition Engine.
 * Angaben des Nutzers haben Vorrang: gesetzte Mengen gelten exakt (ohne Schätzbereich).
 */
import { normalize } from "@/lib/domain/search/fuzzy";
import type { FoodItem } from "../diary";
import type { CorrectionOp } from "./schema";
import { addItem, findItem, removeItem, replaceFood, scaleItem, setAmount, type MealDraft } from "./draft";
import { isAddedFatReference, isDrinkReference, referenceFood } from "./references";

const NUMBER_WORDS: Record<string, number> = { ein: 1, eine: 1, einen: 1, einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fuenf: 5, halb: 0.5, halben: 0.5, halbe: 0.5 };
const FRACTIONS: [RegExp, number][] = [
  [/\b(die |zur )?haelfte\b/, 0.5],
  [/\b(ein |einem )?drittel\b/, 1 / 3],
  [/\bzwei drittel\b/, 2 / 3],
  [/\b(ein |einem )?viertel\b/, 0.25],
  [/\bdrei ?viertel\b/, 0.75],
  [/\bdoppelt(e)?( so viel)?\b/, 2],
];

function num(s: string): number | null {
  const n = Number(s.replace(",", "."));
  if (Number.isFinite(n)) return n;
  return NUMBER_WORDS[s] ?? null;
}

/** Normalisiert, behält aber Dezimalkomma als Punkt. */
function norm(text: string): string {
  return normalize(text.replace(/(\d),(\d)/g, "$1.$2").replace(/(\d)\.(\d)/g, "$1DOT$2")).replace(/(\d)dot(\d)/g, "$1.$2");
}

const UNIT = "(g|gr|gramm|ml|milliliter|kg|l|liter)";
const MEASURE = "(el|essloeffel|tl|teeloeffel|stueck|scheibe|scheiben|portion|portionen)";

/**
 * Übersetzt einen Satz in Operationen oder gibt null zurück (nicht verstanden → KI).
 * Mehrere Sätze/Teile, getrennt durch Punkt, Komma + „und“, werden einzeln gelesen.
 */
export function parseCorrection(text: string): CorrectionOp[] | null {
  const parts = text
    .split(/[.;!\n]+|,\s*(?=und\b)|\bund\b(?=\s+(?:das|die|der|ich|fueg|ohne|kein|nur))/i)
    .map((p) => norm(p))
    .filter(Boolean);
  if (!parts.length) return null;
  const ops: CorrectionOp[] = [];
  for (const p of parts) {
    const op = parsePart(p);
    if (!op) return null;
    ops.push(...op);
  }
  return ops.length ? ops : null;
}

function grams(qty: number, unit: string): number {
  if (unit === "kg" || unit === "l" || unit === "liter") return qty * 1000;
  return qty;
}

function measureUnit(u: string): NonNullable<CorrectionOp["measure"]>["unit"] {
  if (u.startsWith("e")) return "EL";
  if (u.startsWith("t")) return "TL";
  if (u.startsWith("scheibe")) return "Scheibe";
  if (u.startsWith("portion")) return "Portion";
  return "Stück";
}

const clean = (s: string | undefined) =>
  (s ?? "")
    .replace(/\b(hinzu|dazu|noch|bitte|gegessen|getrunken|war|waren|ist|sind|es|davon|insgesamt|nur|auch|mit|im|in|auf|dem|der|die|das|den|vom|von|an)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function parsePart(p: string): CorrectionOp[] | null {
  // „Füge einen Esslöffel Olivenöl hinzu“, „plus 2 EL Pesto“, „dazu 30 g Parmesan“
  let m = p.match(new RegExp(`^(?:fueg\\w*|plus|dazu|noch|zusaetzlich|ausserdem)\\s+(?:noch\\s+)?(\\d+(?:\\.\\d+)?|ein\\w*|zwei|drei|vier|fuenf|halb\\w*)?\\s*(?:${UNIT}|${MEASURE})?\\s*(.+?)(?:\\s+(?:hinzu|dazu))?$`));
  if (m) {
    const qty = m[1] ? num(m[1]) : null;
    const term = clean(m[4]);
    if (!term) return null;
    if (m[2] && qty) return [{ op: "add", target: null, term, grams: grams(qty, m[2]) }];
    if (m[3]) return [{ op: "add", target: null, term, measure: { quantity: qty ?? 1, unit: measureUnit(m[3]) } }];
    return [{ op: "add", target: null, term, measure: qty ? { quantity: qty, unit: "Stück" } : undefined }];
  }

  // „1 EL Olivenöl dazu“, „30 g Parmesan extra“
  m = p.match(new RegExp(`^(\\d+(?:\\.\\d+)?|ein\\w*|zwei|drei|vier|fuenf|halb\\w*)\\s*(?:${UNIT}|${MEASURE})?\\s*(.+?)\\s+(?:dazu|hinzu|extra|zusaetzlich)$`));
  if (m) {
    const qty = num(m[1]);
    const term = clean(m[4]);
    if (!term) return null;
    if (m[2] && qty) return [{ op: "add", target: null, term, grams: grams(qty, m[2]) }];
    if (m[3]) return [{ op: "add", target: null, term, measure: { quantity: qty ?? 1, unit: measureUnit(m[3]) } }];
    return [{ op: "add", target: null, term, measure: qty ? { quantity: qty, unit: "Stück" } : undefined }];
  }

  // „Das ist kein Rindfleisch, sondern Pute.“ / „Pute statt Rind“ / „nicht Reis sondern Couscous“
  m = p.match(/^(?:das |es )?(?:ist |war |sind |waren )?(?:kein\w*|nicht)\s+(.+?)\s+sondern\s+(.+)$/);
  if (m) return [{ op: "replace", target: clean(m[1]) || null, term: clean(m[2]) }];
  m = p.match(/^(.+?)\s+(?:statt|anstatt|anstelle von|anstelle)\s+(.+)$/);
  if (m) return [{ op: "replace", target: clean(m[2]) || null, term: clean(m[1]) }];

  // „Ich habe nur die Hälfte gegessen.“ / „vom Reis nur die Hälfte“ / „doppelt so viel Soße“
  for (const [re, factor] of FRACTIONS) {
    if (!re.test(p)) continue;
    const rest = clean(p.replace(re, " ").replace(/\b(ich|habe|hab|so viel|gegessen|getrunken|nur)\b/g, " "));
    return [{ op: "scale", target: rest || null, factor }];
  }

  // „Das sind 200 g Reis.“ / „Reis: 200 g“ / „200g Hähnchen“ / „Hähnchen war 150 g“
  m = p.match(new RegExp(`^(?:das |es )?(?:sind|ist|waren|war)?\\s*(\\d+(?:\\.\\d+)?)\\s*${UNIT}\\s*(.*)$`));
  if (m) {
    const g = grams(Number(m[1]), m[2]);
    return [{ op: "set_amount", target: clean(m[3]) || null, grams: g }];
  }
  m = p.match(new RegExp(`^(.+?)\\s+(?:sind|ist|waren|war|hat|hatte|wiegt|wog)?\\s*(?:nur |etwa |ca |ungefaehr )?(\\d+(?:\\.\\d+)?)\\s*${UNIT}$`));
  if (m) return [{ op: "set_amount", target: clean(m[1]) || null, grams: grams(Number(m[2]), m[3]) }];

  // „Das Hähnchen wurde ohne Öl gebraten.“ / „ohne Soße“ / „kein Dressing“
  m = p.match(/\bohne\s+(.+?)(?:\s+(?:gebraten|gekocht|zubereitet|gemacht|angebraten))?$/) ?? p.match(/^(?:kein\w*|keine)\s+(.+)$/);
  if (m) {
    const what = clean(m[1]);
    if (!what) return null;
    return [{ op: "remove", target: what }];
  }

  // „Das Getränk ist Cola Zero.“ / „Die Soße ist Tomatensoße“ / „Das ist Pute“
  m = p.match(/^(?:der |die |das )?(.+?)\s+(?:ist|war|sind|waren)\s+(?:eine?n?\s+)?(.+)$/);
  if (m) {
    const target = clean(m[1]);
    const term = clean(m[2]);
    if (!term) return null;
    return [{ op: "replace", target: target || null, term }];
  }
  m = p.match(/^(?:das |es )?(?:ist|war)\s+(?:eine?n?\s+)?(.+)$/);
  if (m && clean(m[1])) return [{ op: "replace", target: null, term: clean(m[1]) }];
  return null;
}

export interface CorrectionContext {
  /** Lebensmittel zu einem Begriff (lokal: Referenzkatalog; `like` = bisheriges Lebensmittel für die Zubereitung). */
  resolve: (term: string, like: string | null) => FoodItem | null;
  key: () => string;
}

export interface CorrectionOutcome {
  draft: MealDraft;
  applied: string[];
  failed: string[];
}

const fmt = (g: number) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(g);

/** Gramm für eine Haushaltsmenge: Portion des Lebensmittels, sonst übliche Werte (EL 15 g, TL 5 g). */
export function measureGrams(food: FoodItem, m: NonNullable<CorrectionOp["measure"]>): number | null {
  const want = m.unit === "EL" ? /^1 el\b/i : m.unit === "TL" ? /^1 tl\b/i : m.unit === "Scheibe" ? /scheibe/i : null;
  const portion = want ? food.portions.find((p) => want.test(p.label)) : food.portions[0];
  const per = portion?.grams ?? (m.unit === "EL" ? 15 : m.unit === "TL" ? 5 : null);
  return per ? Math.round(per * m.quantity * 10) / 10 : null;
}

/** Führt Operationen aus; jede Operation einzeln, damit ein Fehler die anderen nicht verhindert. */
export function applyCorrection(d: MealDraft, ops: CorrectionOp[], ctx: CorrectionContext): CorrectionOutcome {
  let draft = d;
  const applied: string[] = [];
  const failed: string[] = [];
  for (const op of ops) {
    try {
      if (op.op === "set_amount" && op.grams) {
        const it = findItem(draft, op.target);
        if (!it) throw new Error(`Nicht gefunden: ${op.target ?? "Bestandteil"}`);
        draft = setAmount(draft, it.key, op.grams, true);
        applied.push(`${it.food?.name ?? it.detectedName}: ${fmt(op.grams)} g`);
      } else if (op.op === "scale" && op.factor) {
        if (op.target === null) {
          for (const it of draft.items) draft = scaleItem(draft, it.key, op.factor);
          applied.push(`Ganze Mahlzeit × ${fmt(op.factor)}`);
        } else {
          const it = findItem(draft, op.target);
          if (!it) throw new Error(`Nicht gefunden: ${op.target}`);
          draft = scaleItem(draft, it.key, op.factor);
          applied.push(`${it.food?.name ?? it.detectedName} × ${fmt(op.factor)}`);
        }
      } else if (op.op === "remove" && op.target) {
        const it = findItem(draft, op.target);
        if (it) {
          draft = removeItem(draft, it.key);
          applied.push(`Entfernt: ${it.food?.name ?? it.detectedName}`);
        } else if (/^(oel|fett|butter|bratoel)/.test(normalize(op.target))) {
          // „ohne Öl“ ohne erfasstes Öl: nichts zu tun, aber verstanden.
          if (draft.items.some((x) => isAddedFatReference(x.referenceId))) throw new Error("Öl nicht eindeutig");
          applied.push("Kein zugesetztes Fett enthalten");
        } else throw new Error(`Nicht gefunden: ${op.target}`);
      } else if (op.op === "replace") {
        const it = op.target ? findItem(draft, op.target) : draft.items.length === 1 ? draft.items[0] : null;
        const fallbackDrink = !it && op.target && /getraenk|drink/.test(normalize(op.target)) ? draft.items.find((x) => isDrinkReference(x.referenceId)) : null;
        const target = it ?? fallbackDrink ?? null;
        if (!target) throw new Error(`Nicht gefunden: ${op.target ?? "Bestandteil"}`);
        const food = (op.referenceId ? referenceFood(op.referenceId) : null) ?? (op.term ? ctx.resolve(op.term, target.food?.name ?? target.detectedName) : null);
        if (!food) throw new Error(`Kein Lebensmittel zu „${op.term}“ gefunden`);
        draft = replaceFood(draft, target.key, food, op.referenceId ?? null);
        applied.push(`${target.food?.name ?? target.detectedName} → ${food.name}`);
      } else if (op.op === "add") {
        const food = (op.referenceId ? referenceFood(op.referenceId) : null) ?? (op.term ? ctx.resolve(op.term, null) : null);
        if (!food) throw new Error(`Kein Lebensmittel zu „${op.term}“ gefunden`);
        const g = op.grams ?? (op.measure ? measureGrams(food, op.measure) : (food.portions[0]?.grams ?? null));
        if (!g) throw new Error(`Bitte Menge angeben für „${food.name}“`);
        draft = addItem(draft, food, g, ctx.key(), { referenceId: op.referenceId ?? null });
        applied.push(`Hinzugefügt: ${food.name} (${fmt(g)} g)`);
      } else throw new Error("Unvollständige Angabe");
    } catch (e) {
      failed.push((e as Error).message);
    }
  }
  return { draft, applied, failed };
}
