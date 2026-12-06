import "server-only";
import { z } from "zod";

/** Server-Geheimnisse. Niemals in Client-Komponenten importieren. */
const schema = z.object({
  SUPABASE_SECRET_KEY: z.string().min(10).optional(),
  /** Beta: alle Nutzer erhalten Pro-Funktionen (keine fest verdrahtete Paywall). */
  BETA_UNLOCK_ALL: z.enum(["true", "false"]).default("true"),
  COACH_DAILY_LIMIT: z.coerce.number().int().min(0).default(5),
});

export function serverEnv() {
  return schema.parse({
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY || undefined,
    BETA_UNLOCK_ALL: process.env.BETA_UNLOCK_ALL || undefined,
    COACH_DAILY_LIMIT: process.env.COACH_DAILY_LIMIT || undefined,
  });
}
