import { NextResponse } from "next/server";
import { feedbackCsv, type FeedbackRow } from "@/lib/domain/feedback/csv";
import { currentUser } from "@/server/auth";

/** Feedback als CSV (nur Admins; die Datenbankfunktion prüft die Rolle). Enthält keine E-Mail-Adressen. */
export async function GET() {
  const user = await currentUser();
  if (!user) return new NextResponse("Nicht angemeldet", { status: 401 });
  const { data, error } = await user.supabase.rpc("admin_feedback", { p_limit: 1000 });
  if (error) return new NextResponse("Keine Berechtigung", { status: 403 });
  const csv = feedbackCsv((data as FeedbackRow[]) ?? []);
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="spotter-feedback-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
