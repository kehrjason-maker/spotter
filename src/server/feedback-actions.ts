"use server";

import { z } from "zod";
import { currentUser } from "@/server/auth";

const FEEDBACK_CATEGORIES = ["bug", "annoying", "missing_exercise", "slow", "unclear", "idea"] as const;

const schema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES),
  message: z.string().trim().min(3, "Bitte kurz beschreiben (mind. 3 Zeichen).").max(2000),
  page: z.string().max(200).nullable(),
});

/** Beta-Feedback speichern (nur eigenes Konto, RLS). Enthält keine Trainings- oder Gesundheitsdaten. */
export async function sendBetaFeedback(input: unknown): Promise<{ ok: boolean; message?: string }> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Angabe." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const version = (process.env.VERCEL_GIT_COMMIT_SHA ?? "lokal").slice(0, 12);
  const { error } = await user.supabase.from("beta_feedback").insert({
    user_id: user.userId,
    category: parsed.data.category,
    message: parsed.data.message,
    page: parsed.data.page,
    app_version: version,
  });
  if (error) return { ok: false, message: "Speichern fehlgeschlagen. Bitte später erneut versuchen." };
  return { ok: true };
}
