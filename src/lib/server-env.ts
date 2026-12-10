import "server-only";
import { z } from "zod";

/** Server-Geheimnisse. Niemals in Client-Komponenten importieren. */
const schema = z.object({
  SUPABASE_SECRET_KEY: z.string().min(10).optional(),
  /** Beta: alle Nutzer erhalten Pro-Funktionen (keine fest verdrahtete Paywall). */
  BETA_UNLOCK_ALL: z.enum(["true", "false"]).default("true"),
  COACH_DAILY_LIMIT: z.coerce.number().int().min(0).default(5),
  /** KI-Anbieter für die Foto-Erfassung. Ohne Schlüssel ist die Funktion ehrlich „nicht verfügbar“. */
  ANTHROPIC_API_KEY: z.string().min(10).optional(),
  GEMINI_API_KEY: z.string().min(10).optional(),
  /** gemini (Standard) | anthropic | mock (nur Tests, in Produktion gesperrt) | off */
  MEAL_SCAN_PROVIDER: z.enum(["gemini", "anthropic", "mock", "off"]).default("gemini"),
  /** Leer = Standardmodell des Anbieters (gemini-3-flash-preview bzw. claude-haiku-5-5). */
  MEAL_SCAN_MODEL: z.string().min(3).max(80).optional(),
  MEAL_SCAN_EFFORT: z.enum(["low", "medium", "high"]).default("low"),
  MEAL_SCAN_DAILY_LIMIT_FREE: z.coerce.number().int().min(0).max(1000).default(3),
  MEAL_SCAN_DAILY_LIMIT_PRO: z.coerce.number().int().min(0).max(1000).default(10),
  /** true = Foto-Erfassung nur nach Einlösen eines Freischaltcodes (Kostenkontrolle). */
  MEAL_SCAN_REQUIRE_CODE: z.enum(["true", "false"]).default("true"),
});

export function serverEnv() {
  return schema.parse({
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY || undefined,
    BETA_UNLOCK_ALL: process.env.BETA_UNLOCK_ALL || undefined,
    COACH_DAILY_LIMIT: process.env.COACH_DAILY_LIMIT || undefined,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || undefined,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || undefined,
    MEAL_SCAN_PROVIDER: process.env.MEAL_SCAN_PROVIDER || undefined,
    MEAL_SCAN_MODEL: process.env.MEAL_SCAN_MODEL || undefined,
    MEAL_SCAN_EFFORT: process.env.MEAL_SCAN_EFFORT || undefined,
    MEAL_SCAN_DAILY_LIMIT_FREE: process.env.MEAL_SCAN_DAILY_LIMIT_FREE || undefined,
    MEAL_SCAN_DAILY_LIMIT_PRO: process.env.MEAL_SCAN_DAILY_LIMIT_PRO || undefined,
    MEAL_SCAN_REQUIRE_CODE: process.env.MEAL_SCAN_REQUIRE_CODE || undefined,
  });
}
