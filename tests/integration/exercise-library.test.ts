import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

/** Migrationen 0010/0011: Übungsbibliothek und eigene Übungen (RLS, Archivierung, Fremdzugriff). */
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
const customId = `custom_${Math.random().toString(36).slice(2, 12)}`;

beforeAll(async () => {
  [a, b] = await Promise.all([userClient("lib-a"), userClient("lib-b")]);
});

describe("Übungsbibliothek", () => {
  it("enthält über 800 globale Übungen mit Muskelzuordnung und Quellenangabe", async () => {
    const { count } = await a.client.from("exercises").select("id", { count: "exact", head: true }).is("owner_id", null);
    expect(count).toBeGreaterThanOrEqual(800);
    const { data } = await a.client.from("exercises").select("id, source, source_ref, exercise_muscles(muscle_id, role)").eq("id", "front_barbell_squat").single();
    expect(data).toMatchObject({ source: "free-exercise-db", source_ref: "Front_Barbell_Squat" });
    expect((data!.exercise_muscles as { role: string }[]).some((m) => m.role === "primary")).toBe(true);
  });

  it("globale Übungen sind für Nutzer nicht änderbar", async () => {
    const { data } = await a.client.from("exercises").update({ name_de: "Gehackt" }).eq("id", "front_barbell_squat").select("id");
    expect(data ?? []).toHaveLength(0);
  });
});

describe("Eigene Übungen", () => {
  it("lassen sich nur mit custom_-ID für sich selbst anlegen", async () => {
    const bad = await a.client.from("exercises").insert({ id: "kein_custom", owner_id: a.id, name_de: "X Test", name_en: "X", pattern: "other", mechanics: "compound", category: "strength" });
    expect(bad.error).not.toBeNull();
    const foreign = await a.client.from("exercises").insert({ id: `${customId}x`, owner_id: b.id, name_de: "Fremd", name_en: "Fremd", pattern: "other", mechanics: "compound", category: "strength" });
    expect(foreign.error).not.toBeNull();
    const ok = await a.client.from("exercises").insert({ id: customId, owner_id: a.id, name_de: "Brustpresse Gym80", name_en: "Brustpresse Gym80", equipment: ["machine"], pattern: "horizontal_push", mechanics: "compound", category: "strength", load_mode: null, unilateral: false });
    expect(ok.error).toBeNull();
    const m = await a.client.from("exercise_muscles").insert({ exercise_id: customId, muscle_id: "chest", role: "primary" });
    expect(m.error).toBeNull();
  });

  it("sind für andere Nutzer unsichtbar und nicht änderbar", async () => {
    const { data } = await b.client.from("exercises").select("id").eq("id", customId);
    expect(data).toEqual([]);
    const { data: muscles } = await b.client.from("exercise_muscles").select("muscle_id").eq("exercise_id", customId);
    expect(muscles).toEqual([]);
    const upd = await b.client.from("exercises").update({ name_de: "Gehackt" }).eq("id", customId).select("id");
    expect(upd.data ?? []).toHaveLength(0);
    const mapping = await b.client.from("exercise_muscles").insert({ exercise_id: customId, muscle_id: "lats", role: "primary" });
    expect(mapping.error).not.toBeNull();
  });

  it("prüft Namenslänge und Erfassungsart", async () => {
    const short = await a.client.from("exercises").insert({ id: `${customId}s`, owner_id: a.id, name_de: "X", name_en: "X", pattern: "other", mechanics: "compound", category: "strength" });
    expect(short.error).not.toBeNull();
    const mode = await a.client.from("exercises").update({ load_mode: "irgendwas" }).eq("id", customId);
    expect(mode.error).not.toBeNull();
  });

  it("können archiviert und wiederhergestellt werden", async () => {
    const arch = await a.client.from("exercises").update({ archived_at: new Date().toISOString() }).eq("id", customId).select("archived_at");
    expect(arch.data?.[0]?.archived_at).toBeTruthy();
    const back = await a.client.from("exercises").update({ archived_at: null }).eq("id", customId).select("archived_at");
    expect(back.data?.[0]?.archived_at).toBeNull();
  });
});
