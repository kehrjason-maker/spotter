"use server";

import { APP_VERSION_LABEL } from "@/lib/app-version";
import { feedbackInputSchema, isOwnScreenshotPath } from "@/lib/domain/feedback/feedback";
import { currentUser } from "@/server/auth";
import { reportServerError } from "@/server/telemetry";

/**
 * Beta-Feedback speichern (nur eigenes Konto, RLS; höchstens 20 je Stunde, Trigger in Migration 0020).
 * Enthält keine Trainings-, Körper- oder Ernährungswerte; technische Angaben nur nach Zustimmung im Formular.
 */
export async function sendBetaFeedback(input: unknown): Promise<{ ok: boolean; message?: string }> {
  const parsed = feedbackInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Angabe." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const d = parsed.data;
  if (d.screenshotPath && !isOwnScreenshotPath(d.screenshotPath, user.userId)) return { ok: false, message: "Der Screenshot konnte nicht zugeordnet werden." };
  const { error } = await user.supabase.from("beta_feedback").insert({
    user_id: user.userId,
    category: d.category,
    message: d.message,
    details: d.details,
    area: d.area,
    page: d.page,
    tech_info: d.techInfo,
    screenshot_path: d.screenshotPath,
    app_version: APP_VERSION_LABEL.slice(0, 40),
  });
  if (error) {
    if (error.message.includes("feedback_rate_limited")) return { ok: false, message: "Du hast in der letzten Stunde sehr viel Feedback gesendet. Bitte versuche es später erneut." };
    await reportServerError("feedback", error.code ?? "insert", error.message);
    return { ok: false, message: "Senden fehlgeschlagen. Bitte versuche es später erneut." };
  }
  await user.supabase.from("product_events").insert({ user_id: user.userId, event: "feedback_sent" });
  return { ok: true };
}
