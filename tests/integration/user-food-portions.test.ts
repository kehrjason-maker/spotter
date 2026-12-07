import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

/** Migration 0012: eigene Portionen gehören nur der eigenen Person. */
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
beforeAll(async () => {
  [a, b] = await Promise.all([userClient("portion-a"), userClient("portion-b")]);
});

describe("Eigene Portionen", () => {
  it("anlegen, nur selbst sehen, keine fremden Zeilen schreiben", async () => {
    const ok = await a.client.from("user_food_portions").insert({ food_key: "ean:4000000000000", label: "1 Scoop", grams: 30 }).select("user_id").single();
    expect(ok.error).toBeNull();
    expect(ok.data!.user_id).toBe(a.id);
    const foreign = await a.client.from("user_food_portions").insert({ user_id: b.id, food_key: "ean:4000000000000", label: "X", grams: 30 });
    expect(foreign.error).not.toBeNull();
    const seenByB = await b.client.from("user_food_portions").select("id");
    expect(seenByB.data).toHaveLength(0);
    const del = await b.client.from("user_food_portions").delete().eq("user_id", a.id).select("id");
    expect(del.data ?? []).toHaveLength(0);
  });

  it("prüft Grenzen und doppelte Bezeichnungen", async () => {
    const zero = await a.client.from("user_food_portions").insert({ food_key: "ean:1", label: "0", grams: 0 });
    expect(zero.error).not.toBeNull();
    const dup = await a.client.from("user_food_portions").insert({ food_key: "ean:4000000000000", label: "1 Scoop", grams: 31 });
    expect(dup.error).not.toBeNull();
  });
});
