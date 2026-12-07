import "server-only";
import type { TokenUsage } from "@/lib/domain/nutrition/meal-scan/usage";
import { serverEnv } from "@/lib/server-env";

/**
 * Austauschbarer KI-Anbieter für die Bildanalyse. Der Rest der App kennt nur dieses Interface;
 * Ausgaben werden immer serverseitig mit sanitizeScan/sanitizeCorrection geprüft.
 */
export interface ScanImage {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}

export interface ProviderCall<T = unknown> {
  output: T;
  model: string;
  usage: TokenUsage;
}

export interface MealVisionProvider {
  readonly name: string;
  readonly model: string;
  analyze(input: { images: ScanImage[]; context: string; signal: AbortSignal }): Promise<ProviderCall>;
  interpretCorrection(input: { text: string; meal: string; signal: AbortSignal }): Promise<ProviderCall>;
}

export class ProviderError extends Error {
  constructor(
    public readonly kind: "unavailable" | "rate_limited" | "refused" | "invalid_output" | "timeout" | "cancelled" | "upstream",
    message: string,
  ) {
    super(message);
  }
}

export type ProviderStatus = { ok: true; provider: MealVisionProvider } | { ok: false; reason: string };

/** Wählt den Anbieter laut Konfiguration. Ein Test-Anbieter ist in Produktion nie aktiv. */
export async function getProvider(): Promise<ProviderStatus> {
  const env = serverEnv();
  if (env.MEAL_SCAN_PROVIDER === "off") return { ok: false, reason: "Die Foto-Erfassung ist abgeschaltet." };
  if (env.MEAL_SCAN_PROVIDER === "mock") {
    if (process.env.VERCEL_ENV === "production") return { ok: false, reason: "Die Foto-Erfassung ist nicht eingerichtet." };
    const { MockProvider } = await import("./mock");
    return { ok: true, provider: new MockProvider() };
  }
  const missing = { ok: false as const, reason: "Die Foto-Erfassung ist noch nicht freigeschaltet: Der Zugang zum KI-Anbieter fehlt." };
  if (env.MEAL_SCAN_PROVIDER === "gemini") {
    if (!env.GEMINI_API_KEY) return missing;
    const { GeminiProvider } = await import("./gemini");
    return { ok: true, provider: new GeminiProvider(env.GEMINI_API_KEY, env.MEAL_SCAN_MODEL ?? "gemini-3.5-flash-lite") };
  }
  if (!env.ANTHROPIC_API_KEY) return missing;
  const { AnthropicProvider } = await import("./anthropic");
  return { ok: true, provider: new AnthropicProvider(env.ANTHROPIC_API_KEY, env.MEAL_SCAN_MODEL ?? "claude-haiku-5-5", env.MEAL_SCAN_EFFORT) };
}

/** Wer die Fotos erhält (für Einwilligungstext und Datenschutz). */
export function providerLabel(): string {
  const p = serverEnv().MEAL_SCAN_PROVIDER;
  return p === "anthropic" ? "Anthropic (Claude, USA)" : p === "gemini" ? "Google (Gemini API, USA)" : "Test-Anbieter";
}
