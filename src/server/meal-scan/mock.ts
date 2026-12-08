import "server-only";
import type { AiCorrection, AiScan } from "@/lib/domain/nutrition/meal-scan/schema";
import { ProviderError, type MealVisionProvider, type ProviderCall, type ScanImage } from "./provider";

/**
 * Test-Anbieter für lokale Entwicklung und E2E-Tests. Liefert immer dieselbe Beispielmahlzeit
 * (keine echte Bilderkennung). In Produktion gesperrt (siehe getProvider).
 */
export const MOCK_SCAN: AiScan = {
  isFood: true,
  imageIssue: "none",
  mealName: "Reis mit Hähnchen und Brokkoli",
  items: [
    { name: "Reis, gekocht", referenceId: 169757, searchTerm: null, identification: "certain", visibility: "visible", grams: 200, gramsLow: 150, gramsHigh: 260, portionReasoning: "Nimmt etwa ein Drittel eines 27-cm-Tellers ein.", packaged: null },
    { name: "Hähnchenbrust, gebraten", referenceId: 171078, searchTerm: null, identification: "likely", visibility: "visible", grams: 150, gramsLow: 120, gramsHigh: 180, portionReasoning: "Etwa handtellergroß, 2 cm dick.", packaged: null },
    { name: "Brokkoli, gekocht", referenceId: 169967, searchTerm: null, identification: "certain", visibility: "visible", grams: 80, gramsLow: 60, gramsHigh: 110, portionReasoning: "Fünf mittelgroße Röschen.", packaged: null },
    { name: "Dönersoße", referenceId: null, searchTerm: "Dönersoße", identification: "uncertain", visibility: "partly_visible", grams: 30, gramsLow: 15, gramsHigh: 50, portionReasoning: "Kleiner Klecks am Tellerrand.", packaged: null },
  ],
  questions: [
    {
      question: "Wurde das Hähnchen mit Öl gebraten?",
      itemIndex: 1,
      options: [
        { label: "Ja, etwa 1 EL", effect: { type: "add", referenceId: 172336, grams: 10, factor: null } },
        { label: "Nein", effect: { type: "none", referenceId: null, grams: null, factor: null } },
      ],
    },
  ],
  notes: ["Soße am Rand teilweise verdeckt."],
};

/** Beispiel für eine gesprochene Beschreibung („zwei Eier und eine Scheibe Vollkornbrot, dazu ein Kaffee mit Milch“). */
export const MOCK_TEXT_SCAN: AiScan = {
  isFood: true,
  imageIssue: "none",
  mealName: "Eier mit Brot",
  items: [
    { name: "Ei, gekocht", referenceId: 173424, searchTerm: null, identification: "certain", visibility: "visible", grams: 100, gramsLow: 95, gramsHigh: 110, portionReasoning: "Vom Nutzer genannt: 2 Eier à etwa 50 g.", packaged: null },
    { name: "Vollkornbrot", referenceId: 172688, searchTerm: null, identification: "certain", visibility: "visible", grams: 45, gramsLow: 40, gramsHigh: 50, portionReasoning: "Vom Nutzer genannt: 1 Scheibe.", packaged: null },
  ],
  questions: [],
  notes: [],
};

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new ProviderError("cancelled", "Analyse abgebrochen."));
    });
  });

export class MockProvider implements MealVisionProvider {
  readonly name = "mock";
  readonly model = "mock";

  async analyze({ images, signal }: { images: ScanImage[]; context: string; signal: AbortSignal }): Promise<ProviderCall> {
    await wait(Number(process.env.MEAL_SCAN_MOCK_DELAY_MS ?? 400), signal);
    const bytes = images.reduce((s, i) => s + i.base64.length, 0);
    return { output: MOCK_SCAN, model: this.model, usage: { inputTokens: 1500 + Math.round(bytes / 1000), outputTokens: 600, cacheReadTokens: 0, cacheWriteTokens: 0 } };
  }

  async analyzeText({ text, signal }: { text: string; context: string; signal: AbortSignal }): Promise<ProviderCall> {
    await wait(Number(process.env.MEAL_SCAN_MOCK_DELAY_MS ?? 400), signal);
    // „kein Essen“ zum Testen der Ablehnung
    const output: AiScan = /wetter|hallo/i.test(text) ? { isFood: false, imageIssue: "no_food", mealName: "", items: [], questions: [], notes: [] } : MOCK_TEXT_SCAN;
    return { output, model: this.model, usage: { inputTokens: 3000 + text.length, outputTokens: 300, cacheReadTokens: 0, cacheWriteTokens: 0 } };
  }

  async interpretCorrection({ text, signal }: { text: string; meal: string; signal: AbortSignal }): Promise<ProviderCall> {
    await wait(100, signal);
    // Beispiel für eine Korrektur, die der lokale Parser nicht versteht.
    const out: AiCorrection = /sahne/i.test(text)
      ? { understood: true, ops: [{ op: "add", target: null, grams: 30, factor: null, term: "Schlagsahne", referenceId: 170859 }] }
      : { understood: false, ops: [] };
    return { output: out, model: this.model, usage: { inputTokens: 300, outputTokens: 60, cacheReadTokens: 0, cacheWriteTokens: 0 } };
  }
}
