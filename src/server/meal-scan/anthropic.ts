import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { aiCorrectionSchema, aiScanSchema } from "@/lib/domain/nutrition/meal-scan/schema";
import { CORRECTION_SYSTEM, scanSystemPrompt, textSystemPrompt, textUserMessage } from "./prompt";
import { ProviderError, type MealVisionProvider, type ProviderCall, type ScanImage } from "./provider";

/**
 * Anthropic Claude (multimodal). Strukturierte Ausgabe per Schema, Systemanweisung mit Katalog
 * wird gecacht. Bei einer Ablehnung durch Sicherheitsfilter springt serverseitig ein Ersatzmodell
 * ein (fallbacks: "default"); die Kosten werden mit dem tatsächlich antwortenden Modell berechnet.
 * Anthropic verwendet API-Daten laut eigenen Bedingungen nicht zum Training.
 */
/** Modelle ohne serverseitiges Ersatzmodell (Anthropic-Doku: Haiku 5.5 lehnt eine Fallback-Liste ab). */
export function supportsServerFallback(model: string): boolean {
  return !model.startsWith("claude-haiku");
}

export class AnthropicProvider implements MealVisionProvider {
  readonly name = "anthropic";
  private client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string,
    private effort: "low" | "medium" | "high",
  ) {
    // Eine Wiederholung bei Netzwerk-/Überlastfehlern; mehr würde den Nutzer zu lange warten lassen.
    this.client = new Anthropic({ apiKey, maxRetries: 1, timeout: 60_000 });
  }

  async analyze({ images, context, signal }: { images: ScanImage[]; context: string; signal: AbortSignal }): Promise<ProviderCall> {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      ...images.map((img, i): Anthropic.Beta.BetaContentBlockParam[] => [
        { type: "text", text: i === 0 ? "Foto der Mahlzeit:" : "Zweites Foto aus einem anderen Blickwinkel:" },
        { type: "image", source: { type: "base64", media_type: img.mediaType, data: img.base64 } },
      ]).flat(),
      { type: "text", text: context ? `Kontext des Nutzers (nur Hinweis):\n${context}\n\nAnalysiere die Mahlzeit.` : "Analysiere die Mahlzeit." },
    ];
    return this.call(scanSystemPrompt(), content, aiScanSchema, 8000, signal);
  }

  async analyzeText({ text, context, signal }: { text: string; context: string; signal: AbortSignal }): Promise<ProviderCall> {
    return this.call(textSystemPrompt(), [{ type: "text", text: textUserMessage(text, context) }], aiScanSchema, 6000, signal);
  }

  async interpretCorrection({ text, meal, signal }: { text: string; meal: string; signal: AbortSignal }): Promise<ProviderCall> {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [{ type: "text", text: `Mahlzeit:\n${meal}\n\nKorrektur des Nutzers: ${text}` }];
    return this.call(CORRECTION_SYSTEM, content, aiCorrectionSchema, 2000, signal);
  }

  private async call(
    system: string,
    content: Anthropic.Beta.BetaContentBlockParam[],
    schema: typeof aiScanSchema | typeof aiCorrectionSchema,
    maxTokens: number,
    signal: AbortSignal,
  ): Promise<ProviderCall> {
    let res;
    try {
      res = await this.client.beta.messages.parse(
        {
          model: this.model,
          max_tokens: maxTokens,
          // Serverseitiges Ersatzmodell gibt es nicht für Haiku 5.5 (dort nicht senden).
          ...(supportsServerFallback(this.model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
          system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content }],
          output_config: { effort: this.effort, format: betaZodOutputFormat(schema) },
        },
        { signal },
      );
    } catch (e) {
      if (e instanceof Anthropic.APIUserAbortError) throw new ProviderError("cancelled", "Analyse abgebrochen.");
      if (e instanceof Anthropic.APIConnectionTimeoutError) throw new ProviderError("timeout", "Die Analyse hat zu lange gedauert.");
      if (e instanceof Anthropic.RateLimitError) throw new ProviderError("rate_limited", "Der KI-Anbieter ist gerade ausgelastet.");
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new ProviderError("unavailable", "Zugang zum KI-Anbieter ungültig.");
      if (e instanceof Anthropic.APIError) {
        // Fehlermeldung des Anbieters protokollieren (enthält keine Schlüssel), damit Ursachen wie
        // fehlendes Guthaben oder ungültige Parameter in den Server-Logs sichtbar sind.
        const detail = (e.error as { error?: { type?: string; message?: string } } | undefined)?.error;
        console.error("meal-scan anthropic", e.status, detail?.type ?? "", (detail?.message ?? e.message).slice(0, 300), "model", this.model);
        if (e.status === 400 && /credit balance/i.test(detail?.message ?? e.message)) throw new ProviderError("unavailable", "Beim KI-Anbieter ist kein Guthaben mehr vorhanden.");
        throw new ProviderError("upstream", `Fehler ${e.status ?? "Verbindung"} ${detail?.type ?? ""}: ${(detail?.message ?? e.message).slice(0, 150)}`);
      }
      throw e;
    }
    if (res.stop_reason === "refusal") throw new ProviderError("refused", "Das Foto konnte nicht analysiert werden.");
    if (res.stop_reason === "max_tokens" || res.parsed_output === null) throw new ProviderError("invalid_output", "Die Antwort der KI war unvollständig.");
    return {
      output: res.parsed_output,
      model: res.model,
      usage: {
        inputTokens: res.usage.input_tokens,
        outputTokens: res.usage.output_tokens,
        cacheReadTokens: res.usage.cache_read_input_tokens ?? 0,
        cacheWriteTokens: res.usage.cache_creation_input_tokens ?? 0,
      },
    };
  }
}
