import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

/** sync_workout: Idempotenz, Konfliktauflösung, weiches Löschen, Schutz fremder und ausgewerteter Daten. */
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

function snapshot(updatedAt: string, sets: { id: string; reps: number; done: boolean }[], exId = randomUUID(), id = randomUUID()) {
  return {
    id,
    name: "Test",
    planVersionId: null,
    trainingDayId: null,
    isSpontaneous: true,
    scheduledDate: "2026-12-06",
    startedAt: "2026-12-06T10:00:00Z",
    finishedAt: null as string | null,
    abortedByUser: false,
    notes: "",
    updatedAt,
    exercises: [
      {
        id: exId,
        exerciseId: "barbell_bench_press",
        plannedExerciseId: null,
        plan: null,
        skipped: false,
        notes: "",
        sets: sets.map((s) => ({ id: s.id, type: "working", weightKg: 80, reps: s.reps, rir: null, completedAt: s.done ? "2026-12-06T10:05:00Z" : null })),
      },
    ],
  };
}

let a: { client: SupabaseClient; id: string };
let b: { client: SupabaseClient; id: string };
beforeAll(async () => {
  [a, b] = await Promise.all([userClient("sync-a"), userClient("sync-b")]);
});

const liveSets = async (db: SupabaseClient, sessionId: string) => {
  const { data } = await db.from("workout_sets").select("id, reps, deleted_at, workout_exercises!inner(session_id)").eq("workout_exercises.session_id", sessionId);
  return (data ?? []).filter((s) => !s.deleted_at);
};

describe("sync_workout", () => {
  it("legt an und ist idempotent", async () => {
    const s1 = randomUUID();
    const snap = snapshot("2026-12-06T10:05:00Z", [{ id: s1, reps: 8, done: true }]);
    expect((await a.client.rpc("sync_workout", { p: snap })).data).toBe("ok");
    expect((await a.client.rpc("sync_workout", { p: snap })).data).toBe("ok");
    const sets = await liveSets(a.client, snap.id);
    expect(sets).toHaveLength(1);
    const { data: session } = await a.client.from("workout_sessions").select("status, user_id").eq("id", snap.id).single();
    expect(session).toEqual({ status: "in_progress", user_id: a.id });
  });

  it("älterer Stand überschreibt keinen neueren", async () => {
    const s1 = randomUUID();
    const exId = randomUUID();
    const id = randomUUID();
    const newer = snapshot("2026-12-06T10:10:00Z", [{ id: s1, reps: 10, done: true }], exId, id);
    const older = snapshot("2026-12-06T10:05:00Z", [{ id: s1, reps: 6, done: true }], exId, id);
    await a.client.rpc("sync_workout", { p: newer });
    expect((await a.client.rpc("sync_workout", { p: older })).data).toBe("stale");
    expect((await liveSets(a.client, id))[0].reps).toBe(10);
  });

  it("entfernte Sätze werden weich gelöscht", async () => {
    const s1 = randomUUID();
    const s2 = randomUUID();
    const exId = randomUUID();
    const id = randomUUID();
    await a.client.rpc("sync_workout", { p: snapshot("2026-12-06T10:05:00Z", [{ id: s1, reps: 8, done: true }, { id: s2, reps: 8, done: false }], exId, id) });
    await a.client.rpc("sync_workout", { p: snapshot("2026-12-06T10:06:00Z", [{ id: s1, reps: 8, done: true }], exId, id) });
    expect((await liveSets(a.client, id)).map((s) => s.id)).toEqual([s1]);
    const { data: all } = await admin.from("workout_sets").select("id, deleted_at").eq("id", s2).single();
    expect(all!.deleted_at).not.toBeNull();
  });

  it("fremde Sessions können weder überschrieben noch erweitert werden", async () => {
    const snap = snapshot("2026-12-06T10:05:00Z", [{ id: randomUUID(), reps: 8, done: true }]);
    await a.client.rpc("sync_workout", { p: snap });
    const hijack = { ...snapshot("2026-12-06T11:00:00Z", [{ id: randomUUID(), reps: 1, done: true }]), id: snap.id };
    const res = await b.client.rpc("sync_workout", { p: hijack });
    expect(res.error).not.toBeNull();
    const { data } = await admin.from("workout_exercises").select("user_id").eq("session_id", snap.id);
    expect(data!.every((r) => r.user_id === a.id)).toBe(true);
  });

  it("fremde Satz-IDs können nicht übernommen werden", async () => {
    const victimSet = randomUUID();
    await a.client.rpc("sync_workout", { p: snapshot("2026-12-06T10:05:00Z", [{ id: victimSet, reps: 8, done: true }]) });
    const res = await b.client.rpc("sync_workout", { p: snapshot("2026-12-06T10:05:00Z", [{ id: victimSet, reps: 1, done: true }]) });
    expect(res.error).not.toBeNull();
    const { data } = await admin.from("workout_sets").select("reps, user_id").eq("id", victimSet).single();
    expect(data).toEqual({ reps: 8, user_id: a.id });
  });

  it("ausgewertete Sessions sind gesperrt", async () => {
    const snap = snapshot("2026-12-06T10:05:00Z", [{ id: randomUUID(), reps: 8, done: true }]);
    await a.client.rpc("sync_workout", { p: snap });
    await admin.from("workout_sessions").update({ finalized_at: new Date().toISOString(), status: "completed" }).eq("id", snap.id);
    const later = { ...snap, updatedAt: "2026-12-06T12:00:00Z", notes: "geändert" };
    expect((await a.client.rpc("sync_workout", { p: later })).data).toBe("finalized");
    const { data } = await a.client.from("workout_sessions").select("notes").eq("id", snap.id).single();
    expect(data!.notes).toBeNull();
  });

  it("nicht angemeldet: kein Zugriff", async () => {
    const anon = createClient(url, publishable, { auth: { persistSession: false } });
    const res = await anon.rpc("sync_workout", { p: snapshot("2026-12-06T10:05:00Z", []) });
    expect(res.error).not.toBeNull();
  });
});
