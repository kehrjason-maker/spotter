import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Tabellen mit Nutzerdaten (RLS stellt sicher, dass nur eigene Zeilen geliefert werden). */
const TABLES = [
  "profiles",
  "user_goals",
  "training_preferences",
  "nutrition_preferences",
  "consents",
  "feature_unlocks",
  "training_plans",
  "training_plan_versions",
  "training_days",
  "training_day_overrides",
  "deload_weeks",
  "planned_exercises",
  "exercise_preferences",
  "training_goals",
  "beta_feedback",
  "plan_imports",
  "plan_shares",
  "workout_sessions",
  "workout_exercises",
  "workout_sets",
  "personal_records",
  "progression_recommendations",
  "food_logs",
  "meal_scans",
  "water_logs",
  "activity_logs",
  "day_notes",
  "food_favorites",
  "food_search_history",
  "recipes",
  "recipe_ingredients",
  "meals",
  "meal_items",
  "nutrition_targets",
  "weight_logs",
  "body_measurements",
  "progress_photos",
  "health_connections",
  "health_records",
  "coach_conversations",
  "coach_messages",
  "pending_coach_actions",
  "weekly_reports",
  "coach_recommendations",
  "subscriptions",
  "promo_redemptions",
  "user_food_portions",
] as const;

/** Gemeinsame Tabellen, in denen Nutzer eigene Zeilen anlegen: nur die eigenen exportieren, nicht den Katalog. */
const OWNED: { table: string; key: string }[] = [
  { table: "exercises", key: "own_exercises" },
  { table: "foods", key: "own_foods" },
];

export async function GET() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const out: Record<string, unknown> = { exported_at: new Date().toISOString(), format: "spotter-export-v1" };
  for (const t of TABLES) {
    const { data, error } = await supabase.from(t).select("*").limit(50000);
    out[t] = error ? { error: "konnte nicht exportiert werden" } : data;
  }
  for (const { table, key } of OWNED) {
    const { data, error } = await supabase.from(table).select("*").eq("owner_id", claims.claims.sub).limit(50000);
    out[key] = error ? { error: "konnte nicht exportiert werden" } : data;
  }
  return new NextResponse(JSON.stringify(out, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="spotter-export-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
