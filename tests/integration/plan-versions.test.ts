import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

/** Migration 0008: neue Planversionen, Fortführung von Trainingstagen, Wochenänderungen wandern mit. */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

async function userClient(prefix: string) {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: "Sicher-Passwort-123", email_confirm: true });
  if (error) throw error;
  const client = createClient(url, publishable, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email, password: "Sicher-Passwort-123" });
  return { client, id: data.user!.id };
}

const ex = (exerciseId: string, extra: Record<string, unknown> = {}) => ({ exerciseId, sets: 3, repMin: 6, repMax: 10, targetRir: 2, restSeconds: 120, warmupSets: 0, ...extra });
const monday = (() => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
})();

let a: { client: SupabaseClient; id: string };
let b: { client: SupabaseClient; id: string };
let planId: string;
let dayId: string;

beforeAll(async () => {
  [a, b] = await Promise.all([userClient("ver-a"), userClient("ver-b")]);
  const { data, error } = await a.client.rpc("create_training_plan", {
    p_name: "Plan",
    p_source: "manual",
    p_activate: true,
    p_version: { split: "custom", style: "custom", engine_version: "t", rationale: ["Begründung"], created_by: "user", change_note: "Erstellt" },
    p_days: [{ name: "Tag A", kind: "custom", weekday: 0, exercises: [ex("barbell_bench_press", { supersetGroup: "g" }), ex("lat_pulldown", { supersetGroup: "g" })] }],
  });
  if (error) throw error;
  planId = data as string;
  const { data: day } = await a.client.from("training_days").select("id").eq("user_id", a.id).single();
  dayId = day!.id;
  await a.client.from("training_day_overrides").insert({ user_id: a.id, training_day_id: dayId, week_start: monday, action: "skip" });
});

describe("create_plan_version", () => {
  it("legt Version 2 an, führt den Tag fort und kopiert Wochenänderungen", async () => {
    const { data, error } = await a.client.rpc("create_plan_version", {
      p_plan_id: planId,
      p_expected_version: 1,
      p_version: { volume: [], issues: [], change_note: "Aus Training übernommen" },
      p_days: [{ continuesDayId: dayId, name: "Tag A", kind: "custom", weekday: 0, exercises: [ex("dumbbell_bench_press", { sets: 4 })] }],
    });
    expect(error).toBeNull();
    expect(data).toBe(2);
    const { data: plan } = await a.client.from("training_plans").select("current_version").eq("id", planId).single();
    expect(plan!.current_version).toBe(2);
    const { data: v2 } = await a.client.from("training_plan_versions").select("rationale, created_by, change_note, training_days(id, continues_day_id, planned_exercises(exercise_id, sets))").eq("plan_id", planId).eq("version", 2).single();
    expect(v2!.rationale).toEqual(["Begründung"]);
    expect(v2!.change_note).toBe("Aus Training übernommen");
    const newDay = (v2!.training_days as { id: string; continues_day_id: string; planned_exercises: unknown[] }[])[0];
    expect(newDay.continues_day_id).toBe(dayId);
    expect(newDay.planned_exercises).toEqual([{ exercise_id: "dumbbell_bench_press", sets: 4 }]);
    const { data: ov } = await a.client.from("training_day_overrides").select("action").eq("training_day_id", newDay.id).eq("week_start", monday);
    expect(ov).toEqual([{ action: "skip" }]);
    // Version 1 bleibt unverändert
    const { data: v1ex } = await a.client.from("planned_exercises").select("exercise_id, superset_group").eq("training_day_id", dayId).order("position");
    expect(v1ex).toEqual([{ exercise_id: "barbell_bench_press", superset_group: "g" }, { exercise_id: "lat_pulldown", superset_group: "g" }]);
  });

  it("lehnt veraltete Versionen, fremde Pläne und fremde Vorgängertage ab", async () => {
    const days = [{ continuesDayId: dayId, name: "X", kind: "custom", weekday: 0, exercises: [ex("back_squat")] }];
    const stale = await a.client.rpc("create_plan_version", { p_plan_id: planId, p_expected_version: 1, p_version: {}, p_days: days });
    expect(stale.error?.message).toContain("version_conflict");
    const foreign = await b.client.rpc("create_plan_version", { p_plan_id: planId, p_expected_version: 2, p_version: {}, p_days: days });
    expect(foreign.error?.message).toContain("forbidden");
    // Fremder Vorgängertag wird nicht verknüpft (und keine Wochenänderungen kopiert)
    const { error } = await b.client.rpc("create_training_plan", {
      p_name: "B", p_source: "manual", p_activate: true, p_version: { split: "custom", style: "custom" }, p_days: days,
    });
    expect(error).toBeNull();
    const { data: bDays } = await b.client.from("training_days").select("id, continues_day_id").eq("user_id", b.id);
    expect(bDays!.map((d) => d.continues_day_id)).toEqual([null]);
    expect((await b.client.from("training_day_overrides").select("id").eq("user_id", b.id)).data).toEqual([]);
    const anon = createClient(url, publishable, { auth: { persistSession: false } });
    expect((await anon.rpc("create_plan_version", { p_plan_id: planId, p_expected_version: 2, p_version: {}, p_days: days })).error).not.toBeNull();
  });
});
