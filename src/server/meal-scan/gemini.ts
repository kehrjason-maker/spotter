import "server-only";
import { ApiError, GoogleGenAI, ThinkingLevel, type Part } from "@google/genai";
import { z } from "zod";
import { aiCorrectionSchema, aiScanSchema } from "@/lib/domain/nutrition/meal-scan/schema";
import { CORRECTION_SYSTEM, scanSystemPrompt, textSystemPrompt, textUserMessage } from "./prompt";
import { ProviderError, type MealVisionProvider, type ProviderCall, type ScanImage } from "./provider";

/** Von der Gemini-API unterstützte JSON-Schema-Schlüssel (laut SDK-Doku zu responseJsonSchema). */
const KEEP = new Set(["type", "format", "title", "description", "enum", "items", "prefixItems", "minItems", "maxItems", "anyOf", "properties", "additionalProperties", "required"]);

/**
 * Zod-Schema → schlankes JSON-Schema für Gemini. Zahlengrenzen werden bewusst entfernt
 * (weite Grenzen führen dort zu „too many states“); geprüft wird danach serverseitig mit sanitizeScan.
 */
export function geminiSchema(schema: z.ZodType): unknown {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (!node || typeof node !== "object") return node;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      if (!KEEP.has(k)) continue;
      if (k === "properties") out[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([p, s]) => [p, strip(s)]));
      else out[k] = strip(v);
    }
    return out;
  };
  return strip(z.toJSONSchema(schema, { io: "output" }));
}

export const GEMINI_API_VERSION = "v1beta";

const SCAN_SCHEMA = geminiSchema(aiScanSchema);
const CORRECTION_SCHEMA = geminiSchema(aiCorrectionSchema);

/**
 * Google Gemini (multimodal) über die Gemini Developer API. Strukturierte JSON-Ausgabe per Schema.
 * Hinweis Datenschutz: Nur in der kostenpflichtigen Stufe nutzt Google Inhalte nicht zur Produktverbesserung.
 */
export class GeminiProvider implements MealVisionProvider {
  readonly name = "gemini";
  private client: GoogleGenAI;

  constructor(
    apiKey: string,
    readonly model: string,
  ) {
    // SDK 3.x nutzt standardmäßig die stabile API „v1“. Vorschaumodelle (z. B. gemini-3-flash-preview),
    // responseJsonSchema und thinkingConfig gibt es nur unter „v1beta“ → sonst 404 „model not found“.
    this.client = new GoogleGenAI({ apiKey, apiVersion: GEMINI_API_VERSION, httpOptions: { timeout: 60_000 } });
  }

  async analyze({ images, context, signal }: { images: ScanImage[]; context: string; signal: AbortSignal }): Promise<ProviderCall> {
    const parts: Part[] = images.flatMap((img, i): Part[] => [
      { text: i === 0 ? "Foto der Mahlzeit:" : "Zweites Foto aus einem anderen Blickwinkel:" },
      { inlineData: { mimeType: img.mediaType, data: img.base64 } },
    ]);
    parts.push({ text: context ? `Kontext des Nutzers (nur Hinweis):\n${context}\n\nAnalysiere die Mahlzeit.` : "Analysiere die Mahlzeit." });
    return this.call(scanSystemPrompt(), parts, SCAN_SCHEMA, 8000, signal);
  }

  async analyzeText({ text, context, signal }: { text: string; context: string; signal: AbortSignal }): Promise<ProviderCall> {
    return this.call(textSystemPrompt(), [{ text: textUserMessage(text, context) }], SCAN_SCHEMA, 6000, signal);
  }

  async interpretCorrection({ text, meal, signal }: { text: string; meal: string; signal: AbortSignal }): Promise<ProviderCall> {
    return this.call(CORRECTION_SYSTEM, [{ text: `Mahlzeit:\n${meal}\n\nKorrektur des Nutzers: ${text}` }], CORRECTION_SCHEMA, 2000, signal);
  }

  private async call(system: string, parts: Part[], schema: unknown, maxTokens: number, signal: AbortSignal): Promise<ProviderCall> {
    let res;
    try {
      res = await this.client.models.generateContent({
        model: this.model,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          responseJsonSchema: schema,
          maxOutputTokens: maxTokens,
          // Gemini-3-Modelle denken sonst ausführlich (langsamer, teurer); für Erkennung und Mengen reicht „low“.
          ...(this.model.startsWith("gemini-3") ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          abortSignal: signal,
        },
      });
    } catch (e) {
      if (signal.aborted) throw new ProviderError(signal.reason?.name === "TimeoutError" ? "timeout" : "cancelled", "Analyse abgebrochen.");
      if (e instanceof ApiError) {
        console.error("meal-scan gemini", e.status, e.message.slice(0, 300), "model", this.model);
        if (e.status === 429) throw new ProviderError("rate_limited", "Der KI-Anbieter ist gerade ausgelastet.");
        if (e.status === 401 || e.status === 403) throw new ProviderError("unavailable", "Zugang zum KI-Anbieter ungültig.");
        throw new ProviderError("upstream", `Fehler ${e.status}: ${e.message.slice(0, 150)}`);
      }
      console.error("meal-scan gemini", e instanceof Error ? e.message : e);
      throw new ProviderError("upstream", "Keine Verbindung zum KI-Anbieter.");
    }
    if (res.promptFeedback?.blockReason) throw new ProviderError("refused", "Das Foto konnte nicht analysiert werden.");
    const reason = res.candidates?.[0]?.finishReason;
    if (reason && reason !== "STOP") {
      if (reason === "MAX_TOKENS") throw new ProviderError("invalid_output", "Die Antwort der KI war unvollständig.");
      throw new ProviderError("refused", "Das Foto konnte nicht analysiert werden.");
    }
    let output: unknown;
    try {
      output = JSON.parse(res.text ?? "");
    } catch {
      throw new ProviderError("invalid_output", "Die Antwort der KI war unvollständig.");
    }
    const u = res.usageMetadata;
    return {
      output,
      model: this.model,
      usage: {
        inputTokens: u?.promptTokenCount ?? 0,
        // Denk-Token werden wie Ausgabe abgerechnet.
        outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
    };
  }
}
