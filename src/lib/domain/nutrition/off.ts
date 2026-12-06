/**
 * Umwandlung von Open-Food-Facts-Produkten in Spotter-Lebensmittel.
 *
 * Regeln: Es werden ausschließlich gelieferte Werte übernommen. Fehlt ein Wert, bleibt er leer.
 * Einzige Umrechnung: kJ → kcal (1 kcal = 4,184 kJ), falls nur Kilojoule angegeben sind.
 * Produkte ohne Namen oder ohne Energieangabe werden verworfen (nicht sinnvoll protokollierbar).
 * Daten: Open Food Facts, Open Database License (ODbL); Inhalte: Database Contents License (DbCL).
 */
import type { FoodItem, FoodPortion } from "./diary";
import type { NutrientValues } from "./nutrients";

export const OFF_FIELDS = [
  "code",
  "product_name",
  "product_name_de",
  "generic_name_de",
  "brands",
  "quantity",
  "product_quantity",
  "product_quantity_unit",
  "serving_size",
  "serving_quantity",
  "nutriments",
  "completeness",
  "states_tags",
].join(",");

export const OFF_LICENSE = "ODbL 1.0 (Open Food Facts)";

type Num = number | string | undefined | null;
export interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_de?: string;
  generic_name_de?: string;
  brands?: string;
  quantity?: string;
  product_quantity?: Num;
  product_quantity_unit?: string;
  serving_size?: string;
  serving_quantity?: Num;
  nutriments?: Record<string, Num>;
  completeness?: Num;
  states_tags?: string[];
}

function num(v: Num): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const r = (v: number | null, d: number) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

/** Barcode-Prüfung (EAN-8, EAN-13, UPC-A, GTIN-14) inkl. Prüfziffer. */
export function isValidBarcode(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop() as number;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export function mapOffProduct(p: OffProduct): FoodItem | null {
  const name = (p.product_name_de || p.product_name || p.generic_name_de || "").trim();
  const n = p.nutriments ?? {};
  let kcal = num(n["energy-kcal_100g"]);
  if (kcal === null) {
    const kj = num(n["energy-kj_100g"]) ?? (n["energy_unit"] === "kJ" ? num(n["energy_100g"]) : null);
    if (kj !== null) kcal = kj / 4.184;
  }
  if (!name || kcal === null || kcal > 950) return null; // > 950 kcal/100 g ist physikalisch nicht möglich
  const per100: NutrientValues = {
    kcal: Math.round(kcal),
    proteinG: r(num(n.proteins_100g), 1),
    carbsG: r(num(n.carbohydrates_100g), 1),
    fatG: r(num(n.fat_100g), 1),
    fiberG: r(num(n.fiber_100g), 1),
    sugarG: r(num(n.sugars_100g), 1),
    saturatedFatG: r(num(n["saturated-fat_100g"]), 1),
    saltG: r(num(n.salt_100g), 2),
  };
  const unit = (p.product_quantity_unit ?? "").toLowerCase() || (/\d\s*(ml|l|cl)\b/i.test(p.quantity ?? "") ? "ml" : "g");
  const basis = unit === "ml" || unit === "l" || unit === "cl" ? "100ml" : "100g";
  const portions: FoodPortion[] = [];
  const serving = num(p.serving_quantity);
  if (serving && serving > 0 && serving <= 5000) portions.push({ label: p.serving_size ? `Portion (${p.serving_size.trim().slice(0, 40)})` : "Portion", grams: serving, estimated: false });
  const pack = num(p.product_quantity);
  if (pack && pack > 0 && pack <= 5000 && pack !== serving) portions.push({ label: p.quantity ? `Packung (${p.quantity.trim().slice(0, 40)})` : "Packung", grams: pack, estimated: false });
  const brand = (p.brands ?? "").split(",")[0]?.trim() || null;
  const complete = per100.proteinG !== null && per100.carbsG !== null && per100.fatG !== null;
  const code = p.code && isValidBarcode(p.code) ? p.code : null;
  return {
    id: null,
    name: name.slice(0, 160),
    brand: brand ? brand.slice(0, 80) : null,
    barcode: code,
    basis,
    per100,
    portions,
    source: "open_food_facts",
    // OFF-Daten sind von der Community erfasst und nicht von Spotter geprüft.
    quality: complete ? "unverified" : "incomplete",
  };
}
