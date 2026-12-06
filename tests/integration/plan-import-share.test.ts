import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

/** Migration 0009: Import (Transaktion, Idempotenz, Duplikate), Freigaben (Snapshot ohne persönliche Daten, Widerruf, anonymer Zugriff). */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const anon = createClient(url, publishable, { auth: { persistSession: false } });

async function userClient(prefix: string) {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: "Sicher-Passwort-123", email_confirm: true });
  if (error) throw error;
  const client = createClient(url, publishable, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email, password: "Sicher-Passwort-123" });
  return { client, id: data.user!.id };
}

const hash = (c: string) => c.repeat(64).slice(0, 64);
const days = [
  {
    name: "Push",
    kind: "custom",
    weekday: null,
    exercises: [
      { exerciseId: "barbell_bench_press", sets: 3, repMin: 6, repMax: 8, targetRir: null, restSeconds: 150, warmupSets: 1, supersetGroup: null, notes: "Private Notiz", startWeightKg: 82.5, setStyle: "straight" },
      { exerciseId: "dumbbell_lateral_raise", sets: 3, repMin: 12, repMax: 15, targetRir: 1, restSeconds: 60, warmupSets: 0, supersetGroup: "s1", notes: null, startWeightKg: null, setStyle: "dropset" },
      { exerciseId: "cable_triceps_pushdown", sets: 2, repMin: 10, repMax: 12, targetRir: 1, restSeconds: 60, warmupSets: 0, supersetGroup: "s1", notes: null, startWeightKg: null, setStyle: "straight" },
    ],
  },
];
const version = { split: "custom", style: "custom", engine_version: "t", rationale: ["Importiert"], volume: [], issues: [], created_by: "user", change_note: "Importiert" };

function importArgs(over: Record<string, unknown> = {}) {
  return {
    p_import_id: randomUUID(),
    p_content_hash: hash("a"),
    p_source: "alpha_progression",
    p_plan_source: "imported",
    p_name: "Importierter Plan",
    p_activate: false,
    p_force: false,
    p_version: version,
    p_days: days,
    ...over,
  };
}

let a: { client: SupabaseClient; id: string };
let b: { client: SupabaseClient; id: string };
let planId: string;

beforeAll(async () => {
  [a, b] = await Promise.all([userClient("imp-a"), userClient("imp-b")]);
  // vorhandener aktiver Plan
  const { error } = await a.client.rpc("create_training_plan", { p_name: "Bisher", p_source: "manual", p_activate: true, p_version: version, p_days: days });
  if (error) throw error;
});

describe("import_training_plan", () => {
  it("legt den Plan inaktiv an, ohne den aktiven Plan zu ersetzen, mit Startgewicht, Satzstil, Supersatz und Notiz", async () => {
    const args = importArgs();
    const { data, error } = await a.client.rpc("import_training_plan", args);
    expect(error).toBeNull();
    planId = (data as { plan_id: string }).plan_id;
    const { data: plans } = await a.client.from("training_plans").select("name, is_active, source").eq("user_id", a.id).order("created_at");
    expect(plans).toEqual([
      { name: "Bisher", is_active: true, source: "manual" },
      { name: "Importierter Plan", is_active: false, source: "imported" },
    ]);
    const { data: pe } = await a.client
      .from("planned_exercises")
      .select("exercise_id, sets, rep_min, rep_max, target_rir, start_weight_kg, set_style, superset_group, notes, training_days!inner(plan_version_id, training_plan_versions!inner(plan_id))")
      .eq("training_days.training_plan_versions.plan_id", planId)
      .order("position");
    expect(pe!.map((e) => [e.exercise_id, e.sets, e.rep_min, e.rep_max, e.target_rir, e.start_weight_kg, e.set_style, e.superset_group, e.notes])).toEqual([
      ["barbell_bench_press", 3, 6, 8, null, 82.5, "straight", null, "Private Notiz"],
      ["dumbbell_lateral_raise", 3, 12, 15, 1, null, "dropset", "s1", null],
      ["cable_triceps_pushdown", 2, 10, 12, 1, null, "straight", "s1", null],
    ]);
  });

  it("gleiche Import-ID ist idempotent (doppeltes Absenden)", async () => {
    const id = randomUUID();
    const first = await a.client.rpc("import_training_plan", importArgs({ p_import_id: id, p_content_hash: hash("b") }));
    const second = await a.client.rpc("import_training_plan", importArgs({ p_import_id: id, p_content_hash: hash("b") }));
    expect(second.data).toMatchObject({ plan_id: (first.data as { plan_id: string }).plan_id, replayed: true });
  });

  it("gleicher Inhalt wird als Duplikat gemeldet, mit p_force trotzdem importiert", async () => {
    const dup = await a.client.rpc("import_training_plan", importArgs());
    expect((dup.data as { duplicate: { plan_id: string; name: string } }).duplicate).toMatchObject({ plan_id: planId, name: "Importierter Plan" });
    const forced = await a.client.rpc("import_training_plan", importArgs({ p_force: true }));
    expect((forced.data as { plan_id: string }).plan_id).not.toBe(planId);
  });

  it("aktivieren ersetzt den aktiven Plan nur auf Wunsch", async () => {
    const { data } = await a.client.rpc("import_training_plan", importArgs({ p_content_hash: hash("c"), p_activate: true }));
    const { data: active } = await a.client.from("training_plans").select("id").eq("user_id", a.id).eq("is_active", true);
    expect(active).toEqual([{ id: (data as { plan_id: string }).plan_id }]);
    const act = await a.client.rpc("activate_training_plan", { p_plan_id: planId });
    expect(act.error).toBeNull();
    const { data: active2 } = await a.client.from("training_plans").select("id").eq("user_id", a.id).eq("is_active", true);
    expect(active2).toEqual([{ id: planId }]);
  });

  it("fremde Pläne: weder aktivieren noch Importprotokoll lesen", async () => {
    expect((await b.client.rpc("activate_training_plan", { p_plan_id: planId })).error?.message).toMatch(/forbidden/);
    const { data } = await b.client.from("plan_imports").select("id");
    expect(data).toEqual([]);
    expect((await anon.rpc("import_training_plan", importArgs())).error).not.toBeNull();
  });

  it("Fehler mitten im Import hinterlässt nichts (Transaktion)", async () => {
    const before = await a.client.from("training_plans").select("id", { count: "exact", head: true }).eq("user_id", a.id);
    const bad = await a.client.rpc("import_training_plan", importArgs({ p_content_hash: hash("d"), p_days: [{ ...days[0], exercises: [{ ...days[0].exercises[0], exerciseId: "gibt_es_nicht" }] }] }));
    expect(bad.error).not.toBeNull();
    const after = await a.client.from("training_plans").select("id", { count: "exact", head: true }).eq("user_id", a.id);
    expect(after.count).toBe(before.count);
  });
});

describe("Freigaben", () => {
  let token: string;

  it("Snapshot enthält den Plan, aber keine Startgewichte und standardmäßig keine Notizen", async () => {
    const { data, error } = await a.client.rpc("create_plan_share", { p_plan_id: planId, p_include_notes: false });
    expect(error).toBeNull();
    token = data as string;
    expect(token).toMatch(/^[A-Za-z0-9_-]{24}$/);
    const { data: shared } = await anon.rpc("get_shared_plan", { p_token: token });
    const snap = (shared as { snapshot: { name: string; days: { exercises: Record<string, unknown>[] }[] } }).snapshot;
    expect(snap.name).toBe("Importierter Plan");
    expect(snap.days[0].exercises).toHaveLength(3);
    expect(snap.days[0].exercises[0]).toMatchObject({ exerciseId: "barbell_bench_press", sets: 3, repMin: 6, repMax: 8, notes: null });
    expect(JSON.stringify(shared)).not.toMatch(/82\.5|startWeight|start_weight|Private Notiz|user_id/);
  });

  it("Notizen nur auf ausdrücklichen Wunsch", async () => {
    const { data } = await a.client.rpc("create_plan_share", { p_plan_id: planId, p_include_notes: true });
    const { data: shared } = await anon.rpc("get_shared_plan", { p_token: data });
    expect(JSON.stringify(shared)).toMatch(/Private Notiz/);
  });

  it("nur eigene Pläne teilen; fremde Freigaben unsichtbar; Inhalt nicht änderbar", async () => {
    expect((await b.client.rpc("create_plan_share", { p_plan_id: planId, p_include_notes: false })).error?.message).toMatch(/forbidden/);
    expect((await b.client.from("plan_shares").select("id")).data).toEqual([]);
    expect((await anon.from("plan_shares").select("id")).data ?? []).toEqual([]);
    const upd = await a.client.from("plan_shares").update({ snapshot: { hacked: true } }).eq("token", token);
    expect(upd.error).not.toBeNull();
    const ins = await b.client.from("plan_shares").insert({ token: "x".repeat(24), user_id: a.id, plan_id: planId, plan_version: 1, snapshot: {} });
    expect(ins.error).not.toBeNull();
  });

  it("Widerruf: Link liefert danach nichts mehr; andere Nutzer können nicht widerrufen", async () => {
    await b.client.from("plan_shares").update({ revoked_at: new Date().toISOString() }).eq("token", token);
    expect((await anon.rpc("get_shared_plan", { p_token: token })).data).not.toBeNull();
    const { error } = await a.client.from("plan_shares").update({ revoked_at: new Date().toISOString() }).eq("token", token);
    expect(error).toBeNull();
    expect((await anon.rpc("get_shared_plan", { p_token: token })).data).toBeNull();
  });

  it("ungültige oder unbekannte Tokens liefern nichts", async () => {
    expect((await anon.rpc("get_shared_plan", { p_token: "a".repeat(24) })).data).toBeNull();
    expect((await anon.rpc("get_shared_plan", { p_token: "' or 1=1 --" })).data).toBeNull();
  });
});
