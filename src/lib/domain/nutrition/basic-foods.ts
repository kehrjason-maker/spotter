/**
 * Grundnahrungsmittel, die immer lokal auffindbar sind – auch ohne Open Food Facts.
 *
 * Quelle: USDA FoodData Central, SR Legacy (April 2018), gemeinfrei (CC0).
 * Abgerufen am 2026-12-06 aus dem offiziellen Datensatz
 * FoodData_Central_sr_legacy_food_csv_2018-04.zip (Tabellen food_nutrient, food_portion).
 * Rohwerte je 100 g unverändert übernommen; Umrechnungen:
 *  - Kohlenhydrate: USDA „by difference“ enthält Ballaststoffe; EU-Angabe = Wert − Ballaststoffe.
 *  - Salz = Natrium (mg) × 2,5 / 1000.
 * Portionen: Grammgewichte aus food_portion, deutsche Bezeichnungen, als geschätzt markiert.
 */
import { search } from "@/lib/domain/search/fuzzy";
import type { FoodItem, FoodPortion } from "./diary";

/** [kcal, Protein, Kohlenhydrate (by difference), Fett, Ballaststoffe, Zucker, gesättigte Fettsäuren, Natrium mg] */
type UsdaRow = [number, number, number, number, number, number, number, number];

interface BasicFoodDef {
  fdcId: number;
  name: string;
  /** Suchbegriffe (Synonyme, Mehrzahl, Schreibvarianten) */
  aliases?: string[];
  basis?: "100g" | "100ml";
  values: UsdaRow;
  portions?: [string, number][];
}

const DEFS: BasicFoodDef[] = [
  // Obst
  { fdcId: 173944, name: "Banane", aliases: ["Bananen"], values: [89, 1.09, 22.84, 0.33, 2.6, 12.23, 0.112, 1], portions: [["1 mittelgroße Banane (ohne Schale)", 118], ["1 kleine Banane (ohne Schale)", 101]] },
  { fdcId: 171688, name: "Apfel, mit Schale", aliases: ["Äpfel", "Apfel"], values: [52, 0.26, 13.81, 0.17, 2.4, 10.39, 0.028, 1], portions: [["1 mittelgroßer Apfel", 182], ["1 kleiner Apfel", 149]] },
  { fdcId: 169097, name: "Orange", aliases: ["Orangen", "Apfelsine"], values: [47, 0.94, 11.75, 0.12, 2.4, 9.35, 0.015, 0], portions: [["1 mittelgroße Orange (ohne Schale)", 131]] },
  { fdcId: 167762, name: "Erdbeeren", aliases: ["Erdbeere"], values: [32, 0.67, 7.68, 0.3, 2, 4.89, 0.015, 1], portions: [["1 Schale (ca. 1 Tasse)", 144]] },
  { fdcId: 171711, name: "Heidelbeeren", aliases: ["Blaubeeren", "Heidelbeere", "Blaubeere"], values: [57, 0.74, 14.49, 0.33, 2.4, 9.96, 0.028, 1], portions: [["1 Tasse", 148]] },
  { fdcId: 174683, name: "Weintrauben", aliases: ["Trauben", "Weintraube"], values: [69, 0.72, 18.1, 0.16, 0.9, 15.48, 0.054, 2], portions: [["10 Trauben", 49]] },
  { fdcId: 168153, name: "Kiwi, grün", aliases: ["Kiwis"], values: [61, 1.14, 14.66, 0.52, 3, 8.99, 0.029, 3], portions: [["1 Kiwi (ohne Schale)", 69]] },
  { fdcId: 169118, name: "Birne", aliases: ["Birnen"], values: [57, 0.36, 15.23, 0.14, 3.1, 9.75, 0.022, 1], portions: [["1 mittelgroße Birne", 178]] },
  { fdcId: 169124, name: "Ananas", values: [50, 0.54, 13.12, 0.12, 1.4, 9.85, 0.009, 1], portions: [["1 Tasse Stücke", 165]] },
  { fdcId: 167765, name: "Wassermelone", aliases: ["Melone"], values: [30, 0.61, 7.55, 0.15, 0.4, 6.2, 0.016, 1], portions: [["1 Spalte (ca. 1/16 Melone)", 286]] },
  { fdcId: 169910, name: "Mango", aliases: ["Mangos"], values: [60, 0.82, 14.98, 0.38, 1.6, 13.66, 0.092, 1], portions: [["1 Mango (Fruchtfleisch)", 336]] },
  { fdcId: 167755, name: "Himbeeren", aliases: ["Himbeere"], values: [52, 1.2, 11.94, 0.65, 6.5, 4.42, 0.019, 1], portions: [["1 Tasse", 123]] },
  { fdcId: 171705, name: "Avocado", aliases: ["Avocados"], values: [160, 2, 8.53, 14.66, 6.7, 0.66, 2.126, 7], portions: [["1 Avocado (Fruchtfleisch)", 201]] },
  // Gemüse
  { fdcId: 170457, name: "Tomate", aliases: ["Tomaten"], values: [18, 0.88, 3.89, 0.2, 1.2, 2.63, 0.028, 5], portions: [["1 große Tomate", 182], ["1 Cocktailtomate", 17]] },
  { fdcId: 168409, name: "Salatgurke, mit Schale", aliases: ["Gurke", "Gurken"], values: [15, 0.65, 3.63, 0.11, 0.5, 1.67, 0.037, 2], portions: [["1 Gurke", 301]] },
  { fdcId: 170393, name: "Karotte", aliases: ["Möhre", "Möhren", "Karotten", "Mohrrübe"], values: [41, 0.93, 9.58, 0.24, 2.8, 4.74, 0.032, 69], portions: [["1 mittelgroße Karotte", 61]] },
  { fdcId: 170379, name: "Brokkoli", aliases: ["Broccoli"], values: [34, 2.82, 6.64, 0.37, 2.6, 1.7, 0.114, 33], portions: [["1 Tasse gehackt", 91]] },
  { fdcId: 170108, name: "Paprika, rot", aliases: ["Paprikaschote"], values: [26, 0.99, 6.03, 0.3, 2.1, 4.2, 0.059, 4], portions: [["1 mittelgroße Paprika", 119]] },
  { fdcId: 168462, name: "Spinat, roh", aliases: ["Blattspinat"], values: [23, 2.86, 3.63, 0.39, 2.2, 0.42, 0.063, 79] },
  { fdcId: 169248, name: "Eisbergsalat", aliases: ["Salat", "Kopfsalat"], values: [14, 0.9, 2.97, 0.14, 1.2, 1.97, 0.018, 10] },
  { fdcId: 170000, name: "Zwiebel", aliases: ["Zwiebeln"], values: [40, 1.1, 9.34, 0.1, 1.7, 4.24, 0.042, 4], portions: [["1 große Zwiebel", 150]] },
  { fdcId: 170026, name: "Kartoffel, roh, mit Schale", aliases: ["Kartoffeln"], values: [77, 2.05, 17.49, 0.09, 2.1, 0.82, 0.025, 6], portions: [["1 mittelgroße Kartoffel", 213]] },
  { fdcId: 168482, name: "Süßkartoffel, roh", aliases: ["Süßkartoffeln"], values: [86, 1.57, 20.12, 0.05, 3, 4.18, 0.018, 55], portions: [["1 Süßkartoffel (ca. 13 cm)", 130]] },
  { fdcId: 169291, name: "Zucchini", values: [17, 1.21, 3.11, 0.32, 1, 2.5, 0.084, 8], portions: [["1 mittelgroße Zucchini", 196]] },
  { fdcId: 169251, name: "Champignons, weiß, roh", aliases: ["Pilze", "Champignon"], values: [22, 3.09, 3.26, 0.34, 1, 1.98, 0.05, 5] },
  // Getreide, Brot, Beilagen
  { fdcId: 169756, name: "Reis, weiß, ungekocht", aliases: ["Reis", "Langkornreis"], values: [365, 7.13, 79.95, 0.66, 1.3, 0.12, 0.18, 5] },
  { fdcId: 169757, name: "Reis, weiß, gekocht", aliases: ["Reis"], values: [130, 2.69, 28.17, 0.28, 0.4, 0.05, 0.077, 1], portions: [["1 Tasse", 158]] },
  { fdcId: 169704, name: "Naturreis, gekocht", aliases: ["Vollkornreis", "Reis"], values: [123, 2.74, 25.58, 0.97, 1.6, 0.24, 0.26, 4], portions: [["1 Tasse", 202]] },
  { fdcId: 168927, name: "Nudeln, ungekocht", aliases: ["Pasta", "Spaghetti", "Teigwaren"], values: [371, 13.04, 74.67, 1.51, 3.2, 2.67, 0.277, 6] },
  { fdcId: 168928, name: "Nudeln, gekocht", aliases: ["Pasta", "Spaghetti", "Teigwaren"], values: [158, 5.8, 30.86, 0.93, 1.8, 0.56, 0.176, 1] },
  { fdcId: 173904, name: "Haferflocken", aliases: ["Hafer", "Porridge"], values: [379, 13.15, 67.7, 6.52, 10.1, 0.99, 1.11, 6], portions: [["1 Tasse", 81]] },
  { fdcId: 172688, name: "Weizenvollkornbrot (Toastbrot-Art)", aliases: ["Vollkorntoast", "Vollkornbrot", "Brot"], values: [252, 12.45, 42.71, 3.5, 6, 4.34, 0.722, 455], portions: [["1 Scheibe", 32]] },
  { fdcId: 174924, name: "Weißbrot / Toastbrot", aliases: ["Toast", "Weißbrot", "Brot"], values: [266, 8.85, 49.42, 3.33, 2.7, 5.67, 0.698, 490], portions: [["1 Scheibe", 29]] },
  // Eier, Milchprodukte
  { fdcId: 171287, name: "Hühnerei, roh", aliases: ["Ei", "Eier"], values: [143, 12.56, 0.72, 9.51, 0, 0.37, 3.126, 142], portions: [["1 Ei (Größe L, ohne Schale)", 50], ["1 Ei (Größe M, ohne Schale)", 44]] },
  { fdcId: 171265, name: "Vollmilch (3,25 % Fett)", aliases: ["Milch"], basis: "100g", values: [61, 3.15, 4.8, 3.25, 0, 5.05, 1.865, 43], portions: [["1 Glas (ca. 250 ml)", 244]] },
  { fdcId: 170872, name: "Fettarme Milch (1 % Fett)", aliases: ["Milch", "Magermilch"], values: [42, 3.37, 4.99, 0.97, 0, 5.2, 0.633, 44], portions: [["1 Glas (ca. 250 ml)", 244]] },
  { fdcId: 171284, name: "Naturjoghurt (Vollmilch)", aliases: ["Joghurt", "Jogurt"], values: [61, 3.47, 4.66, 3.25, 0, 4.66, 2.096, 46] },
  { fdcId: 170894, name: "Griechischer Joghurt natur, 0 % Fett", aliases: ["Joghurt", "Skyr"], values: [59, 10.19, 3.6, 0.39, 0, 3.24, 0.117, 36], portions: [["1 Becher", 170]] },
  { fdcId: 172182, name: "Hüttenkäse (2 % Fett)", aliases: ["Körniger Frischkäse", "Cottage Cheese"], values: [81, 10.45, 4.76, 2.27, 0, 4, 1.235, 308] },
  { fdcId: 173414, name: "Cheddar", aliases: ["Käse"], values: [403, 22.87, 3.37, 33.31, 0, 0.48, 18.867, 653] },
  { fdcId: 170845, name: "Mozzarella (Vollmilch)", aliases: ["Käse"], values: [299, 22.17, 2.4, 22.14, 0, 0, 13.9, 486] },
  { fdcId: 170848, name: "Parmesan", aliases: ["Käse", "Parmigiano"], values: [392, 35.75, 3.22, 25, 0, 0.11, 14.85, 1175] },
  { fdcId: 173420, name: "Feta", aliases: ["Käse", "Schafskäse"], values: [265, 14.21, 3.88, 21.49, 0, 0, 13.3, 1139] },
  { fdcId: 173418, name: "Frischkäse (Doppelrahmstufe)", aliases: ["Frischkäse"], values: [350, 6.15, 5.52, 34.44, 0, 3.76, 20.213, 314], portions: [["1 EL", 14.5]] },
  { fdcId: 170859, name: "Schlagsahne", aliases: ["Sahne"], values: [340, 2.84, 2.84, 36.08, 0, 2.92, 23.032, 27], portions: [["1 EL", 15]] },
  // Fette, Nüsse, Süßes
  { fdcId: 173410, name: "Butter, gesalzen", aliases: ["Butter"], values: [717, 0.85, 0.06, 81.11, 0, 0.06, 51.368, 643], portions: [["1 EL", 14.2]] },
  { fdcId: 171413, name: "Olivenöl", aliases: ["Öl"], values: [884, 0, 0, 100, 0, 0, 13.808, 2], portions: [["1 EL", 13.5], ["1 TL", 4.5]] },
  { fdcId: 172470, name: "Erdnussbutter, ohne Salz", aliases: ["Erdnussmus"], values: [598, 22.21, 22.31, 51.36, 5, 10.49, 10.325, 17], portions: [["2 EL", 32]] },
  { fdcId: 170567, name: "Mandeln", aliases: ["Mandel"], values: [579, 21.15, 21.55, 49.93, 12.5, 4.35, 3.802, 1], portions: [["1 Handvoll (ca. 23 Stück)", 28.35]] },
  { fdcId: 170187, name: "Walnüsse", aliases: ["Walnuss", "Nüsse"], values: [654, 15.23, 13.71, 65.21, 6.7, 2.61, 6.126, 2] },
  { fdcId: 169640, name: "Honig", values: [304, 0.3, 82.4, 0, 0.2, 82.12, 0, 4], portions: [["1 EL", 21]] },
  { fdcId: 169655, name: "Zucker", aliases: ["Haushaltszucker"], values: [387, 0, 99.98, 0, 0, 99.8, 0, 1], portions: [["1 TL", 4.2]] },
  { fdcId: 170273, name: "Zartbitterschokolade (70–85 % Kakao)", aliases: ["Schokolade", "Bitterschokolade"], values: [598, 7.79, 45.9, 42.63, 10.9, 23.99, 24.489, 20] },
  // Fleisch, Fisch, Hülsenfrüchte
  { fdcId: 171077, name: "Hähnchenbrust, roh", aliases: ["Hähnchen", "Hühnchen", "Hühnerbrust", "Hähnchenbrustfilet"], values: [120, 22.5, 0, 2.62, 0, 0, 0.563, 45] },
  { fdcId: 171477, name: "Hähnchenbrust, gegart (ohne Haut)", aliases: ["Hähnchen", "Hühnchen", "Hühnerbrust"], values: [165, 31.02, 0, 3.57, 0, 0, 1.01, 74] },
  { fdcId: 174036, name: "Rinderhackfleisch (20 % Fett), roh", aliases: ["Hackfleisch", "Rinderhack", "Hack"], values: [254, 17.17, 0, 20, 0, 0, 7.581, 66] },
  { fdcId: 175167, name: "Lachs (Zucht), roh", aliases: ["Lachsfilet"], values: [208, 20.42, 0, 13.42, 0, 0, 3.05, 59] },
  { fdcId: 173709, name: "Thunfisch in Wasser, abgetropft", aliases: ["Thunfisch"], values: [86, 19.44, 0, 0.96, 0, 0, 0.211, 247], portions: [["1 Dose, abgetropft (ca. 165 g)", 165]] },
  { fdcId: 172420, name: "Linsen, getrocknet", aliases: ["Linsen"], values: [352, 24.63, 63.35, 1.06, 10.7, 2.03, 0.154, 6] },
  { fdcId: 172421, name: "Linsen, gekocht", aliases: ["Linsen"], values: [116, 9.02, 20.13, 0.38, 7.9, 1.8, 0.053, 2] },
  { fdcId: 173757, name: "Kichererbsen, gekocht", aliases: ["Kichererbse"], values: [164, 8.86, 27.42, 2.59, 7.6, 4.8, 0.269, 7] },
  { fdcId: 173740, name: "Kidneybohnen, gekocht", aliases: ["Bohnen", "Kidney-Bohnen"], values: [127, 8.67, 22.8, 0.5, 6.4, 0.32, 0.073, 1] },
  { fdcId: 172448, name: "Tofu, fest", aliases: ["Tofu"], values: [78, 9.04, 2.85, 4.17, 0.9, 0.6, 0.793, 12] },
];

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

function toFood(d: BasicFoodDef): FoodItem {
  const [kcal, p, cByDiff, f, fib, sug, sat, na] = d.values;
  const portions: FoodPortion[] = (d.portions ?? []).map(([label, grams]) => ({ label, grams, estimated: true }));
  return {
    id: null,
    name: d.name,
    brand: null,
    barcode: null,
    basis: d.basis ?? "100g",
    per100: {
      kcal,
      proteinG: p,
      carbsG: r1(Math.max(0, cByDiff - fib)),
      fatG: f,
      fiberG: fib,
      sugarG: sug,
      saturatedFatG: sat,
      saltG: r2((na * 2.5) / 1000),
    },
    portions,
    source: "spotter_curated",
    quality: "verified",
  };
}

export interface BasicFood {
  food: FoodItem;
  fdcId: number;
  /** Suchtexte: Name und Synonyme */
  terms: string[];
}

export const BASIC_FOODS: BasicFood[] = DEFS.map((d) => ({ food: toFood(d), fdcId: d.fdcId, terms: [d.name, ...(d.aliases ?? [])] }));

export const BASIC_FOODS_SOURCE = "USDA FoodData Central (SR Legacy), gemeinfrei";

/** Lokale, fehlertolerante Suche in den Grundnahrungsmitteln (ohne Netz). */
export function searchBasicFoods(query: string, limit = 5): FoodItem[] {
  return search(
    BASIC_FOODS.map((b) => ({ item: b.food, primary: [b.food.name], secondary: b.terms.slice(1) })),
    query,
    limit,
  ).map((r) => r.item);
}
