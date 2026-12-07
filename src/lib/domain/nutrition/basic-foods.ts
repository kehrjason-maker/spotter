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

/** [kcal, Protein, Kohlenhydrate (by difference), Fett, Ballaststoffe, Zucker, gesättigte Fettsäuren, Natrium mg]; null = in der Quelle nicht angegeben */
type UsdaRow = [number, number, number, number, number | null, number | null, number, number];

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
  // ── Zubereitete Lebensmittel, Beilagen, Soßen und Getränke (für Foto-Erfassung und Suche) ──
  // Gleiche Quelle (SR Legacy), abgerufen am 2026-12-07. Gegarte Varianten getrennt von rohen.
  { fdcId: 171078, name: "Hähnchenbrust, gebraten (ohne Haut, ohne Panade)", aliases: ["Hähnchen gebraten", "Hühnchen gebraten", "Chicken"], values: [187, 33.44, 0.51, 4.71, 0, 0, 1.29, 79] },
  { fdcId: 172388, name: "Hähnchenschenkel, gegart (ohne Haut)", aliases: ["Hähnchenkeule", "Hühnerschenkel"], values: [179, 24.76, 0, 8.15, 0, 0, 2.311, 106], portions: [["1 Schenkel (ohne Haut, ohne Knochen)", 116]] },
  { fdcId: 171475, name: "Hähnchenbrust, paniert und frittiert (mit Haut)", aliases: ["Hähnchen paniert", "Backhendl", "Chicken frittiert"], values: [260, 24.84, 8.99, 13.2, 0.3, 0, 3.52, 275] },
  { fdcId: 173321, name: "Chicken Nuggets / Hähnchenstreifen, frittiert", aliases: ["Nuggets", "Chicken Tenders", "Chicken Strips"], values: [271, 19.22, 17.25, 13.95, 1.2, 0.4, 2.493, 769], portions: [["1 Streifen", 30]] },
  { fdcId: 171481, name: "Putenfleisch, gegart (ohne Haut)", aliases: ["Pute", "Truthahn", "Putenbrust"], values: [159, 29.06, 0, 3.84, 0, 0, 1.132, 101] },
  { fdcId: 171799, name: "Rinderhackfleisch (20 % Fett), gebraten", aliases: ["Hackfleisch gebraten", "Hack gebraten"], values: [272, 27, 0, 17.36, 0, 0, 6.546, 91] },
  { fdcId: 171797, name: "Rinder-Burgerpatty (20 % Fett), gegrillt", aliases: ["Burgerpatty", "Patty", "Frikadelle Rind"], values: [270, 25.75, 0, 17.78, 0, 0, 6.764, 75] },
  { fdcId: 168729, name: "Rindersteak (Hüfte), gegrillt", aliases: ["Steak", "Rumpsteak", "Hüftsteak"], values: [257, 26.8, 0, 15.75, 0, 0, 6.202, 54] },
  { fdcId: 171203, name: "Rindfleisch, geschmort (Gulasch-Stücke)", aliases: ["Gulasch", "Schmorfleisch", "Rindergulasch"], values: [191, 32.41, 0, 6.82, 0, 0, 2.8, 67] },
  { fdcId: 172544, name: "Lammhackfleisch, gegrillt", aliases: ["Lammhack", "Lamm"], values: [283, 24.75, 0, 19.65, 0, 0, 8.12, 81] },
  { fdcId: 168250, name: "Schweinefilet, gegart", aliases: ["Schweinefleisch", "Schweinelende"], values: [143, 26.17, 0, 3.51, 0, 0, 1.198, 57] },
  { fdcId: 171620, name: "Bratwurst (Schwein), gegart", aliases: ["Bratwurst", "Wurst"], values: [333, 13.72, 2.85, 29.18, 0, 0, 9.998, 846], portions: [["1 Bratwurst", 85]] },
  { fdcId: 173864, name: "Kochschinken (ca. 11 % Fett)", aliases: ["Schinken", "Kochschinken"], values: [164, 16.6, 3.63, 8.8, 1.3, 1, 0.5, 814], portions: [["1 Scheibe", 28]] },
  { fdcId: 174603, name: "Salami (Schwein)", aliases: ["Salami"], values: [425, 21.7, 1.2, 37, 0, 1.2, 13.1, 1890] },
  { fdcId: 175168, name: "Lachs (Zucht), gegart", aliases: ["Lachs gebraten", "Lachsfilet gegart"], values: [206, 22.1, 0, 12.35, 0, 0, 2.397, 61] },
  { fdcId: 171956, name: "Kabeljau, gegart", aliases: ["Kabeljau", "Dorsch", "Fischfilet", "Weißfisch"], values: [105, 22.83, 0, 0.86, 0, 0, 0.168, 78] },
  { fdcId: 173423, name: "Spiegelei (in Fett gebraten)", aliases: ["Spiegelei", "Ei gebraten", "Spiegeleier"], values: [196, 13.61, 0.83, 14.84, 0, 0.4, 4.323, 207], portions: [["1 Ei (groß)", 46]] },
  { fdcId: 172187, name: "Rührei", aliases: ["Rühreier"], values: [149, 9.99, 1.61, 10.98, 0, 1.39, 3.331, 145], portions: [["aus 1 Ei (groß)", 61]] },
  { fdcId: 173424, name: "Ei, hart gekocht", aliases: ["gekochtes Ei", "Frühstücksei"], values: [155, 12.58, 1.12, 10.61, 0, 1.12, 3.267, 124], portions: [["1 Ei (groß)", 50]] },
  { fdcId: 170440, name: "Kartoffeln, gekocht (ohne Schale)", aliases: ["Salzkartoffeln", "Pellkartoffeln", "gekochte Kartoffeln"], values: [86, 1.71, 20.01, 0.1, 1.8, 0.89, 0.026, 5], portions: [["1 mittelgroße Kartoffel", 167]] },
  { fdcId: 168555, name: "Kartoffelpüree (mit Milch und Butter)", aliases: ["Kartoffelbrei", "Püree", "Stampf"], values: [113, 1.86, 16.81, 4.22, 1.5, 1.43, 2.613, 317] },
  { fdcId: 170698, name: "Pommes frites (frittiert)", aliases: ["Pommes", "Fritten", "Fries"], values: [312, 3.43, 41.44, 14.73, 3.8, 0.3, 2.336, 210], portions: [["kleine Portion", 71], ["mittlere Portion", 117], ["große Portion", 154]] },
  { fdcId: 168483, name: "Süßkartoffel, gebacken", aliases: ["Süßkartoffel gegart"], values: [90, 2.01, 20.71, 0.15, 3.3, 6.48, 0.052, 36] },
  { fdcId: 173905, name: "Haferbrei (mit Wasser gekocht)", aliases: ["Porridge", "Haferschleim", "Oatmeal"], values: [71, 2.54, 12, 1.52, 1.7, 0.27, 0.31, 4] },
  { fdcId: 169700, name: "Couscous, gekocht", aliases: ["Couscous"], values: [112, 3.79, 23.22, 0.16, 1.4, 0.1, 0.029, 5] },
  { fdcId: 168917, name: "Quinoa, gekocht", aliases: ["Quinoa"], values: [120, 4.4, 21.3, 1.92, 2.8, 0.87, 0.231, 7] },
  { fdcId: 174915, name: "Fladenbrot / Pita", aliases: ["Pita", "Fladenbrot", "Dönerbrot"], values: [275, 9.1, 55.7, 1.2, 2.2, 1.3, 0.166, 536], portions: [["1 großes Pita (16 cm)", 60]] },
  { fdcId: 172796, name: "Burgerbrötchen", aliases: ["Burger Bun", "Hamburgerbrötchen"], values: [279, 9.77, 50.12, 3.91, 1.8, 7.28, 0.842, 494], portions: [["1 Brötchen", 44]] },
  { fdcId: 175031, name: "Brötchen (Weizen)", aliases: ["Semmel", "Schrippe", "Weizenbrötchen", "Kaiserbrötchen"], values: [293, 9.9, 52.7, 4.3, 2.3, 1.77, 0.606, 544], portions: [["1 Brötchen", 57]] },
  { fdcId: 172684, name: "Roggenbrot", aliases: ["Roggenmischbrot", "Graubrot"], values: [259, 8.5, 48.3, 3.3, 5.8, 3.85, 0.626, 603], portions: [["1 Scheibe", 32]] },
  { fdcId: 174987, name: "Croissant (Butter)", aliases: ["Croissant", "Hörnchen"], values: [406, 8.2, 45.8, 21, 2.6, 11.26, 11.659, 384], portions: [["1 kleines Croissant", 42]] },
  { fdcId: 174899, name: "Bagel", values: [264, 10.56, 52.38, 1.32, 1.6, 8.43, 0.36, 422], portions: [["1 Bagel", 99]] },
  { fdcId: 167535, name: "Weizentortilla (Wrap)", aliases: ["Wrap", "Tortilla"], values: [297, 8.01, 49.27, 7.58, 2.4, 2.66, 1.225, 742], portions: [["1 Tortilla", 49]] },
  { fdcId: 175009, name: "Pfannkuchen", aliases: ["Pancakes", "Eierkuchen"], values: [227, 6.4, 28.3, 9.7, null, null, 2.122, 439], portions: [["1 Pfannkuchen (15 cm)", 77]] },
  { fdcId: 175039, name: "Waffel", aliases: ["Waffeln"], values: [291, 7.9, 32.9, 14.1, null, null, 2.866, 511], portions: [["1 Waffel (18 cm)", 75]] },
  { fdcId: 174928, name: "Paniermehl", aliases: ["Semmelbrösel", "Panade"], values: [395, 13.35, 71.98, 5.3, 4.5, 6.2, 1.203, 732] },
  { fdcId: 170317, name: "Pizza mit Käse (Tiefkühl, gebacken)", aliases: ["Pizza Margherita", "Pizza"], values: [268, 10.36, 29.02, 12.28, 2.2, 3.57, 4.272, 447] },
  { fdcId: 173295, name: "Pizza Salami (Pizzakette)", aliases: ["Pizza Salami", "Pepperoni-Pizza", "Pizza"], values: [282, 11.74, 31.98, 11.91, 2.3, 3.26, 5.092, 685], portions: [["1 Stück (1/8 Pizza, 35 cm)", 111]] },
  { fdcId: 169967, name: "Brokkoli, gekocht", aliases: ["Brokkoli gegart"], values: [35, 2.38, 7.18, 0.41, 3.3, 1.39, 0.079, 41] },
  { fdcId: 170472, name: "Gemüsemischung, gekocht", aliases: ["Mischgemüse", "Gemüse", "Buttergemüse ohne Butter"], values: [65, 2.86, 13.09, 0.15, 4.4, 3.12, 0.031, 35] },
  { fdcId: 170394, name: "Karotten, gekocht", aliases: ["Möhren gekocht"], values: [35, 0.76, 8.22, 0.18, 3, 3.45, 0.03, 58] },
  { fdcId: 169141, name: "Grüne Bohnen, gekocht", aliases: ["Brechbohnen", "Prinzessbohnen"], values: [35, 1.89, 7.88, 0.28, 3.2, 3.63, 0.064, 1] },
  { fdcId: 170017, name: "Erbsen, gekocht", aliases: ["Erbsen"], values: [78, 5.15, 14.26, 0.27, 4.5, 4.4, 0.049, 72] },
  { fdcId: 168463, name: "Spinat, gekocht", aliases: ["Blattspinat gekocht"], values: [23, 2.97, 3.75, 0.26, 2.4, 0.43, 0.043, 70] },
  { fdcId: 168550, name: "Paprika, in Öl gebraten", aliases: ["Paprika gebraten"], values: [133, 1.04, 6.57, 12.75, 1.8, 4.28, 1.557, 21] },
  { fdcId: 169253, name: "Champignons, gebraten", aliases: ["Pilze gebraten"], values: [26, 3.58, 4.04, 0.33, 1.8, 0, 0.04, 12] },
  { fdcId: 169247, name: "Römersalat", aliases: ["Romanasalat", "Blattsalat"], values: [17, 1.23, 3.29, 0.3, 2.1, 1.19, 0.039, 8] },
  { fdcId: 169975, name: "Weißkohl, roh", aliases: ["Kohl", "Krautsalat"], values: [25, 1.28, 5.8, 0.1, 2.5, 3.2, 0.034, 18] },
  { fdcId: 169977, name: "Rotkohl, roh", aliases: ["Blaukraut", "Rotkraut"], values: [31, 1.43, 7.37, 0.16, 2.1, 3.83, 0.021, 27] },
  { fdcId: 169214, name: "Mais (Dose, abgetropft)", aliases: ["Mais", "Maiskörner"], values: [67, 2.29, 14.34, 1.22, 2, 4.44, 0.245, 205] },
  { fdcId: 173735, name: "Schwarze Bohnen, gekocht", aliases: ["Bohnen schwarz"], values: [132, 8.86, 23.71, 0.54, 8.7, 0.32, 0.139, 1] },
  { fdcId: 174289, name: "Hummus", values: [237, 7.78, 15, 17.82, 5.5, 0.62, 2.562, 426], portions: [["1 EL", 15]] },
  { fdcId: 171192, name: "Tomatensoße (Pasta-Soße, fertig)", aliases: ["Tomatensauce", "Marinara", "Pastasoße", "Napoli"], values: [50, 1.39, 7.43, 1.61, 1.8, 4.91, 0.218, 437] },
  { fdcId: 171579, name: "Pesto (Basilikum)", aliases: ["Pesto"], values: [418, 9.83, 10.09, 37.6, 1.8, 6.33, 7.07, 603], portions: [["1 EL", 16]] },
  { fdcId: 171191, name: "Käsesoße", aliases: ["Käsesauce"], values: [174, 6.71, 6.83, 13.29, 0.5, 0.42, 6.01, 828] },
  { fdcId: 171564, name: "Bratensoße (Rind, fertig)", aliases: ["Bratensauce", "Soße", "Jus"], values: [53, 3.75, 4.81, 2.36, 0.4, 0.21, 1.153, 633] },
  { fdcId: 174277, name: "Sojasoße", aliases: ["Sojasauce", "Shoyu"], values: [53, 8.14, 4.93, 0.57, 0.8, 0.4, 0.073, 5493], portions: [["1 EL", 16]] },
  { fdcId: 171167, name: "Teriyakisoße", aliases: ["Teriyaki"], values: [89, 5.93, 15.56, 0.02, 0.1, 14.1, 0, 3833], portions: [["1 EL", 18]] },
  { fdcId: 168556, name: "Ketchup", aliases: ["Tomatenketchup"], values: [101, 1.04, 27.4, 0.1, 0.3, 21.27, 0.014, 907], portions: [["1 EL", 17], ["1 Portionsbeutel", 9]] },
  { fdcId: 171009, name: "Mayonnaise", aliases: ["Mayo"], values: [680, 0.96, 0.57, 74.85, 0, 0.57, 11.703, 635], portions: [["1 EL", 13.8]] },
  { fdcId: 172234, name: "Senf (mittelscharf)", aliases: ["Senf"], values: [60, 3.74, 5.83, 3.34, 4, 0.92, 0.214, 1104], portions: [["1 TL", 5]] },
  { fdcId: 171019, name: "Italienisches Dressing", aliases: ["Dressing", "Salatdressing"], values: [240, 0.41, 12.12, 21.12, 0, 10.77, 2.948, 993], portions: [["1 EL", 14.7]] },
  { fdcId: 171417, name: "Essig-Öl-Dressing (Vinaigrette)", aliases: ["Vinaigrette", "Essig und Öl"], values: [449, 0, 2.5, 50.1, 0, 2.5, 9.1, 1], portions: [["1 EL", 16]] },
  { fdcId: 173592, name: "Ranch-Dressing (cremig)", aliases: ["Joghurtdressing", "Cremiges Dressing", "Knoblauchsoße"], values: [430, 1.32, 5.9, 44.54, 0, 4.69, 6.964, 901], portions: [["1 EL", 15]] },
  { fdcId: 171402, name: "Thousand-Island-Dressing (Burgersoße)", aliases: ["Burgersoße", "Cocktailsoße"], values: [379, 1.09, 14.64, 35.06, 0.8, 15.18, 5.092, 962], portions: [["1 EL", 16]] },
  { fdcId: 169055, name: "Caesar-Dressing", aliases: ["Caesar"], values: [542, 2.17, 3.3, 57.85, 0.5, 2.81, 8.789, 1209], portions: [["1 EL", 14.7]] },
  { fdcId: 171257, name: "Saure Sahne / Schmand", aliases: ["Schmand", "Sauerrahm", "Saure Sahne", "Crème fraîche"], values: [198, 2.44, 4.63, 19.35, 0, 3.41, 10.14, 31], portions: [["1 EL", 12]] },
  { fdcId: 171304, name: "Griechischer Joghurt natur (Vollmilch)", aliases: ["Griechischer Joghurt", "Joghurt griechisch"], values: [97, 9, 3.98, 5, 0, 4, 2.395, 35] },
  { fdcId: 171241, name: "Gouda", aliases: ["Käse"], values: [356, 24.94, 2.22, 27.44, 0, 2.22, 17.614, 819], portions: [["1 Scheibe (ca. 20 g)", 20]] },
  { fdcId: 171251, name: "Emmentaler", aliases: ["Schweizer Käse", "Käse"], values: [393, 26.96, 1.44, 30.99, 0, 0, 18.227, 187] },
  { fdcId: 172336, name: "Rapsöl", aliases: ["Öl", "Bratöl", "Pflanzenöl"], values: [884, 0, 0, 100, 0, 0, 7.365, 0], portions: [["1 EL", 14], ["1 TL", 4.5]] },
  { fdcId: 171017, name: "Sonnenblumenöl", aliases: ["Öl", "Bratöl"], values: [884, 0, 0, 100, 0, 0, 10.1, 0], portions: [["1 EL", 13.6], ["1 TL", 4.5]] },
  { fdcId: 173180, name: "Proteinpulver (Whey)", aliases: ["Whey", "Eiweißpulver", "Proteinshake-Pulver"], values: [352, 78.13, 6.25, 1.56, 3.1, 0, 0.781, 156], portions: [["1 Messlöffel (ca. 30 g)", 30]] },
  { fdcId: 173177, name: "Whey-Isolat (Pulver)", aliases: ["Isolat"], values: [359, 58.14, 29.07, 1.16, 0, 1.16, 0.581, 372] },
  { fdcId: 171646, name: "Knuspermüsli / Granola", aliases: ["Granola", "Müsli", "Crunchy"], values: [489, 13.67, 53.88, 24.31, 8.9, 19.8, 3.957, 26] },
  { fdcId: 173806, name: "Erdnüsse, geröstet (ungesalzen)", aliases: ["Erdnüsse"], values: [587, 24.35, 21.26, 49.66, 8.4, 4.9, 7.723, 6], portions: [["1 Handvoll", 28.35]] },
  { fdcId: 169677, name: "Kartoffelchips (gesalzen)", aliases: ["Chips"], values: [532, 6.39, 53.83, 33.98, 3.1, 0.33, 3.4, 527] },
  { fdcId: 172716, name: "Schokoladenkekse (Cookies)", aliases: ["Cookies", "Kekse"], values: [492, 5.1, 65.36, 24.72, 2, 32.9, 8.091, 311], portions: [["1 Keks", 12.9]] },
  { fdcId: 167587, name: "Vollmilchschokolade", aliases: ["Milchschokolade", "Schokolade"], values: [535, 7.65, 59.4, 29.66, 3.4, 51.5, 18.509, 79] },
  { fdcId: 168000, name: "Nuss-Nougat-Creme", aliases: ["Schokoaufstrich", "Nougatcreme"], values: [539, 5.41, 62.36, 29.73, 5.4, 54.05, 28.423, 41], portions: [["1 EL", 18.5]] },
  { fdcId: 169641, name: "Konfitüre / Marmelade", aliases: ["Marmelade", "Konfitüre", "Fruchtaufstrich"], values: [278, 0.37, 68.86, 0.07, 1.1, 48.5, 0.01, 32], portions: [["1 EL", 20]] },
  { fdcId: 167575, name: "Vanilleeis", aliases: ["Eis", "Eiscreme", "Speiseeis"], values: [207, 3.5, 23.6, 11, 0.7, 21.22, 6.79, 80], portions: [["1 Kugel (ca. 1/2 Tasse)", 66]] },
  // Getränke (Werte je 100 g; bei Wasser-ähnlichen Getränken entspricht 1 g etwa 1 ml)
  { fdcId: 174852, name: "Cola (mit Zucker)", aliases: ["Cola", "Coca-Cola", "Pepsi"], values: [42, 0, 10.36, 0.25, 0, 9.94, 0, 3], portions: [["1 Dose (330 ml)", 343], ["1 Flasche (500 ml)", 520]] },
  { fdcId: 175099, name: "Cola Zero / Light (mit Süßstoff)", aliases: ["Cola Zero", "Cola light", "Coke Zero", "Diet Cola"], values: [2, 0.11, 0.29, 0.03, 0, 0, 0, 8], portions: [["1 Dose (330 ml)", 330], ["1 Flasche (500 ml)", 500]] },
  { fdcId: 173205, name: "Zitronenlimonade (mit Zucker)", aliases: ["Limonade", "Sprite", "7up", "Limo"], values: [41, 0.09, 10.42, 0, 0, 10.38, 0, 10], portions: [["1 Dose (330 ml)", 343]] },
  { fdcId: 174821, name: "Energydrink (mit Zucker)", aliases: ["Energy", "Energydrink"], values: [62, 0.42, 15, 0, 0, 13.75, 0, 48], portions: [["1 Dose (250 ml)", 250]] },
  { fdcId: 174822, name: "Energydrink, zuckerfrei", aliases: ["Energy zero", "Energy sugarfree"], values: [4, 0.42, 0.42, 0, 0, 0, 0, 42], portions: [["1 Dose (250 ml)", 250]] },
  { fdcId: 169098, name: "Orangensaft", aliases: ["O-Saft"], values: [45, 0.7, 10.4, 0.2, 0.2, 8.4, 0.024, 1], portions: [["1 Glas (ca. 250 ml)", 248]] },
  { fdcId: 173933, name: "Apfelsaft", values: [46, 0.1, 11.3, 0.13, 0.2, 9.62, 0.022, 4], portions: [["1 Glas (ca. 250 ml)", 248]] },
  { fdcId: 168746, name: "Bier", aliases: ["Pils", "Helles"], values: [43, 0.46, 3.55, 0, 0, 0, 0, 4], portions: [["1 Flasche (0,5 l)", 504], ["1 Glas (0,33 l)", 333]] },
  { fdcId: 173190, name: "Rotwein", aliases: ["Wein"], values: [85, 0.07, 2.61, 0, 0, 0.62, 0, 4], portions: [["1 Glas (ca. 150 ml)", 147]] },
  { fdcId: 174837, name: "Weißwein", aliases: ["Wein"], values: [82, 0.07, 2.6, 0, 0, 0.96, 0, 5], portions: [["1 Glas (ca. 150 ml)", 147]] },
  { fdcId: 171890, name: "Kaffee, schwarz", aliases: ["Kaffee", "Filterkaffee", "Americano"], values: [1, 0.12, 0, 0.02, 0, 0, 0.002, 2], portions: [["1 Tasse (ca. 240 ml)", 237]] },
  { fdcId: 173227, name: "Schwarzer Tee (ohne Zucker)", aliases: ["Tee"], values: [1, 0, 0.3, 0, 0, 0, 0.002, 3], portions: [["1 Tasse (ca. 240 ml)", 237]] },
  { fdcId: 173647, name: "Wasser", aliases: ["Leitungswasser", "Mineralwasser"], values: [0, 0, 0, 0, 0, 0, 0, 4], portions: [["1 Glas (ca. 250 ml)", 250]] },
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
      // Ohne Ballaststoffangabe bleibt der USDA-Wert (inkl. Ballaststoffe) stehen: leicht zu hoch statt erfunden.
      carbsG: r1(Math.max(0, cByDiff - (fib ?? 0))),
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
