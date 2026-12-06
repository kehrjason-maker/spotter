/**
 * Zentrale Feature-Aufteilung Free/Pro. Änderungen nur hier.
 * Die Prüfung erfolgt serverseitig (src/server/entitlements.ts).
 */
export const FEATURES = {
  workout_tracking: "free",
  manual_plans: "free",
  basic_nutrition: "free",
  body_weight: "free",
  basic_stats: "free",
  generated_plans: "pro",
  progression_recommendations: "pro",
  adaptive_nutrition: "pro",
  meal_plans: "pro",
  advanced_stats: "pro",
  weekly_reports: "pro",
  ai_coach: "pro",
  health_integrations: "pro",
} as const satisfies Record<string, "free" | "pro">;

export type Feature = keyof typeof FEATURES;

export const PRICING = {
  pro: { monthlyEur: 6.99 },
} as const;
