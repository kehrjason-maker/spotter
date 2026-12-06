import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

/** Migration 0005: Trainingspause, Tagesverschiebung, gespeicherte Mahlzeiten und Rezepte (RLS und Transaktionen). */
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

let a: { client: SupabaseClient; id: string };
let b: { client: SupabaseClient; id: string };
let dayId: string;

beforeAll(async () => {
  [a, b] = await Promise.all([userClient("daily-a"), userClient("daily-b")]);
  const { data: plan, error } = await a.client.from("training_plans").insert({ user_id: a.id, name: "P", source: "manual", is_active: true }).select("id").single();
  if (error) throw error;
  const { data: version, error: e2 } = await a.client
    .from("training_plan_versions")
    .insert({ plan_id: plan.id, user_id: a.id, version: 1, split: "full_body", style: "x" })
    .select("id")
    .single();
  if (e2) throw e2;
  const { data: day, error: e3 } = await a.client.from("training_days").insert({ plan_version_id: version.id, user_id: a.id, position: 1, name: "Ganzkörper A", kind: "full", weekday: 0 }).select("id").single();
  if (e3) throw e3;
  dayId = day.id;
});

const item = (name: string, kcal: number | null) => ({ foodId: null, name, amountG: 100, quantity: null, portionLabel: null, kcal, proteinG: 10, carbsG: 20, fatG: 5, fiberG: null });

describe("save_food_collection", () => {
  it("speichert eine Mahlzeit mit Snapshots und ersetzt Bestandteile beim Bearbeiten", async () => {
    const id = randomUUID();
    const first = await a.client.rpc("save_food_collection", { p: { kind: "meal", id, name: "Frühstück", slot: "breakfast", items: [item("Haferflocken", 300), item("Milch", null)] } });
    expect(first.error).toBeNull();
    expect(first.data).toBe(id);
    await a.client.rpc("save_food_collection", { p: { kind: "meal", id, name: "Frühstück neu", slot: "breakfast", items: [item("Skyr", 120)] } });
    const { data } = await a.client.from("meals").select("name, meal_items(name_snapshot, kcal, food_id)").eq("id", id).single();
    expect(data).toEqual({ name: "Frühstück neu", meal_items: [{ name_snapshot: "Skyr", kcal: 120, food_id: null }] });
  });

  it("speichert ein Rezept mit Portionen", async () => {
    const id = randomUUID();
    const r = await a.client.rpc("save_food_collection", { p: { kind: "recipe", id, name: "Chili", servings: 4, instructions: "Kochen", items: [item("Hack", 1000), item("Bohnen", 400)] } });
    expect(r.error).toBeNull();
    const { data } = await a.client.from("recipe_ingredients").select("position, name_snapshot").eq("recipe_id", id).order("position");
    expect(data).toEqual([
      { position: 1, name_snapshot: "Hack" },
      { position: 2, name_snapshot: "Bohnen" },
    ]);
  });

  it("verhindert Lesen und Überschreiben durch andere Nutzer", async () => {
    const id = randomUUID();
    await a.client.rpc("save_food_collection", { p: { kind: "meal", id, name: "Geheim", slot: null, items: [item("A", 1)] } });
    expect((await b.client.from("meals").select("id").eq("id", id)).data).toEqual([]);
    expect((await b.client.from("meal_items").select("id").eq("meal_id", id)).data).toEqual([]);
    const hijack = await b.client.rpc("save_food_collection", { p: { kind: "meal", id, name: "Übernommen", slot: null, items: [item("B", 1)] } });
    expect(hijack.error).not.toBeNull();
    const { data } = await a.client.from("meals").select("name, meal_items(name_snapshot)").eq("id", id).single();
    expect(data).toEqual({ name: "Geheim", meal_items: [{ name_snapshot: "A" }] });
  });

  it("lehnt leere Mahlzeiten ab", async () => {
    const r = await a.client.rpc("save_food_collection", { p: { kind: "meal", id: randomUUID(), name: "Leer", slot: null, items: [] } });
    expect(r.error).not.toBeNull();
  });
});

describe("training_day_overrides", () => {
  it("erlaubt Verschieben nur innerhalb der Woche und nur für eigene Tage", async () => {
    const ok = await a.client.from("training_day_overrides").insert({ user_id: a.id, training_day_id: dayId, week_start: "2026-11-30", action: "move", moved_to: "2026-12-03" });
    expect(ok.error).toBeNull();
    const outside = await a.client.from("training_day_overrides").upsert(
      { user_id: a.id, training_day_id: dayId, week_start: "2026-11-30", action: "move", moved_to: "2026-12-08" },
      { onConflict: "training_day_id,week_start" },
    );
    expect(outside.error).not.toBeNull();
    const notMonday = await a.client.from("training_day_overrides").insert({ user_id: a.id, training_day_id: dayId, week_start: "2026-12-01", action: "skip" });
    expect(notMonday.error).not.toBeNull();
    const foreign = await b.client.from("training_day_overrides").insert({ user_id: b.id, training_day_id: dayId, week_start: "2026-12-07", action: "skip" });
    expect(foreign.error).not.toBeNull();
    expect((await b.client.from("training_day_overrides").select("id").eq("training_day_id", dayId)).data).toEqual([]);
  });
});

describe("Trainingspause in sync_workout", () => {
  it("überträgt Pausenzeit und laufende Pause", async () => {
    const id = randomUUID();
    const base = {
      id,
      name: "Test",
      planVersionId: null,
      trainingDayId: null,
      isSpontaneous: true,
      scheduledDate: "2026-12-06",
      startedAt: "2026-12-06T10:00:00Z",
      finishedAt: null,
      abortedByUser: false,
      notes: "",
      exercises: [],
    };
    await a.client.rpc("sync_workout", { p: { ...base, pausedSeconds: 300, pausedAt: "2026-12-06T10:30:00Z", updatedAt: "2026-12-06T10:30:00Z" } });
    let { data } = await a.client.from("workout_sessions").select("paused_seconds, paused_at").eq("id", id).single();
    expect(data).toEqual({ paused_seconds: 300, paused_at: "2026-12-06T10:30:00+00:00" });
    await a.client.rpc("sync_workout", { p: { ...base, pausedSeconds: 900, pausedAt: null, updatedAt: "2026-12-06T10:40:00Z" } });
    ({ data } = await a.client.from("workout_sessions").select("paused_seconds, paused_at").eq("id", id).single());
    expect(data).toEqual({ paused_seconds: 900, paused_at: null });
  });

  it("bleibt kompatibel mit Ständen ohne Pausenfelder", async () => {
    const id = randomUUID();
    const r = await a.client.rpc("sync_workout", {
      p: { id, name: "Alt", planVersionId: null, trainingDayId: null, isSpontaneous: true, scheduledDate: null, startedAt: "2026-12-06T10:00:00Z", finishedAt: null, abortedByUser: false, notes: "", updatedAt: "2026-12-06T10:01:00Z", exercises: [] },
    });
    expect(r.data).toBe("ok");
    const { data } = await a.client.from("workout_sessions").select("paused_seconds").eq("id", id).single();
    expect(data?.paused_seconds).toBe(0);
  });
});

describe("Migration 0006: Übungseinstellungen, Check-in, Supersätze", () => {
  it("Übungseinstellungen sind privat", async () => {
    const ok = await a.client.from("exercise_preferences").upsert({ user_id: a.id, exercise_id: "barbell_bench_press", rest_seconds: 180, note: "Bank 3" });
    expect(ok.error).toBeNull();
    expect((await b.client.from("exercise_preferences").select("note").eq("user_id", a.id)).data).toEqual([]);
    const foreign = await b.client.from("exercise_preferences").insert({ user_id: a.id, exercise_id: "lat_pulldown", rest_seconds: 60 });
    expect(foreign.error).not.toBeNull();
    const bad = await a.client.from("exercise_preferences").upsert({ user_id: a.id, exercise_id: "barbell_bench_press", rest_seconds: 5000 });
    expect(bad.error).not.toBeNull();
  });

  it("überträgt Supersatz-Gruppen und speichert den Check-in getrennt vom Sync", async () => {
    const id = randomUUID();
    const ex = (exerciseId: string, group: string | null) => ({ id: randomUUID(), exerciseId, plannedExerciseId: null, plan: null, skipped: false, supersetGroup: group, notes: "", sets: [] });
    const p = {
      id,
      name: "Supersatz",
      planVersionId: null,
      trainingDayId: null,
      isSpontaneous: true,
      scheduledDate: null,
      startedAt: "2026-12-06T10:00:00Z",
      finishedAt: "2026-12-06T11:00:00Z",
      abortedByUser: false,
      notes: "",
      updatedAt: "2026-12-06T11:00:00Z",
      exercises: [ex("barbell_bench_press", "g1"), ex("lat_pulldown", "g1"), ex("back_squat", null)],
    };
    expect((await a.client.rpc("sync_workout", { p })).data).toBe("ok");
    const { data } = await a.client.from("workout_exercises").select("position, superset_group").eq("session_id", id).order("position");
    expect(data!.map((r) => r.superset_group)).toEqual(["g1", "g1", null]);

    const upd = await a.client.from("workout_sessions").update({ checkin_effort: 8, checkin_energy: 4, checkin_discomfort: null, checkin_at: new Date().toISOString() }).eq("id", id).select("id");
    expect(upd.data).toHaveLength(1);
    expect((await a.client.from("workout_sessions").update({ checkin_effort: 11 }).eq("id", id)).error).not.toBeNull();
    // erneuter Sync lässt den Check-in unverändert
    await a.client.rpc("sync_workout", { p: { ...p, notes: "x", updatedAt: "2026-12-06T11:05:00Z" } });
    const { data: s } = await a.client.from("workout_sessions").select("checkin_effort, checkin_energy").eq("id", id).single();
    expect(s).toEqual({ checkin_effort: 8, checkin_energy: 4 });
    expect((await b.client.from("workout_sessions").update({ checkin_effort: 1 }).eq("id", id).select("id")).data).toEqual([]);
  });

  it("überträgt die Satzdauer von Halteübungen und begrenzt sie", async () => {
    const id = randomUUID();
    const setId = randomUUID();
    const exId = randomUUID();
    const p = (durationSeconds: number | null | undefined, updatedAt: string) => ({
      id,
      name: "Halten",
      planVersionId: null,
      trainingDayId: null,
      isSpontaneous: true,
      scheduledDate: null,
      startedAt: "2026-12-06T10:00:00Z",
      finishedAt: null,
      abortedByUser: false,
      notes: "",
      updatedAt,
      exercises: [
        {
          id: exId,
          exerciseId: "plank",
          plannedExerciseId: null,
          plan: null,
          skipped: false,
          notes: "",
          sets: [{ id: setId, type: "working", weightKg: null, reps: null, rir: null, durationSeconds, completedAt: "2026-12-06T10:05:00Z" }],
        },
      ],
    });
    expect((await a.client.rpc("sync_workout", { p: p(45, "2026-12-06T10:05:00Z") })).data).toBe("ok");
    const read = async () => (await a.client.from("workout_sets").select("duration_seconds, reps").eq("id", setId).single()).data;
    expect(await read()).toEqual({ duration_seconds: 45, reps: null });
    // Ältere App-Versionen senden keine Dauer: Feld wird zu null, kein Fehler.
    const old = await a.client.rpc("sync_workout", { p: p(undefined, "2026-12-06T10:06:00Z") });
    expect(old.error?.message ?? old.data).toBe("ok");
    expect((await read())!.duration_seconds).toBeNull();
    expect((await a.client.rpc("sync_workout", { p: p(4000, "2026-12-06T10:07:00Z") })).error).not.toBeNull();
  });
});
