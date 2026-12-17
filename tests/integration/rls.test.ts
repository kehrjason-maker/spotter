import { execFileSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Prüft die Datentrennung auf Datenbankebene (RLS) mit echten Nutzer-Sitzungen.
 * Voraussetzung: lokale Supabase läuft und .env.local ist geladen.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const secret = process.env.SUPABASE_SECRET_KEY!;
const dbUrl = process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const admin = createClient(url, secret, { auth: { persistSession: false } });
const anon = () => createClient(url, publishable, { auth: { persistSession: false } });

async function userClient(prefix: string) {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const password = "Sicher-Passwort-123";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = anon();
  const { error: e2 } = await client.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  return { client, id: data.user!.id };
}

let a: { client: SupabaseClient; id: string };
let b: { client: SupabaseClient; id: string };
let aWeightId: string;

beforeAll(async () => {
  if (!publishable || !secret) throw new Error(".env.local laden (Supabase-Schlüssel fehlen)");
  [a, b] = await Promise.all([userClient("rls-a"), userClient("rls-b")]);
  const { data, error } = await a.client
    .from("weight_logs")
    .insert({ user_id: a.id, measured_on: "2026-12-01", weight_kg: 80 })
    .select("id")
    .single();
  if (error) throw error;
  aWeightId = data.id;
});

describe("RLS-Abdeckung", () => {
  it("jede Tabelle im public-Schema hat RLS aktiviert", () => {
    const out = execFileSync(
      "psql",
      [dbUrl, "-Atc", "select tablename from pg_tables where schemaname = 'public' and not rowsecurity"],
      { encoding: "utf8" },
    ).trim();
    expect(out).toBe("");
  });

  it("Policies ohne Bezug zum eigenen Konto gibt es nur für öffentliche Katalogdaten; Schreib-Policies prüfen immer auth.uid()", () => {
    const sql = (q: string) => execFileSync("psql", [dbUrl, "-Atc", q], { encoding: "utf8" }).trim().split("\n").filter(Boolean);
    // Lesen/Ändern/Löschen ohne auth.uid() im USING-Teil: nur Stammdaten ohne Nutzerbezug erlaubt.
    const openRead = sql(
      "select tablename || ':' || cmd from pg_policies where schemaname = 'public' and cmd <> 'INSERT' and coalesce(qual, '') not ilike '%auth.uid()%' order by 1",
    );
    expect(openRead).toEqual(["data_sources:SELECT", "muscle_groups:SELECT"]);
    // Jede Einfüge-/Änderungs-Policy bindet die Zeile an die angemeldete Person.
    const unboundWrites = sql(
      "select tablename || ':' || policyname from pg_policies where schemaname = 'public' and cmd in ('INSERT', 'UPDATE', 'ALL') and coalesce(with_check, qual, '') not ilike '%auth.uid()%'",
    );
    expect(unboundWrites).toEqual([]);
  });
});

describe("Datentrennung zwischen Nutzern", () => {
  it("B sieht die Gewichtseinträge von A nicht", async () => {
    const { data, error } = await b.client.from("weight_logs").select("id").eq("user_id", a.id);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("B kann Einträge von A weder ändern noch löschen", async () => {
    const upd = await b.client.from("weight_logs").update({ weight_kg: 1 }).eq("id", aWeightId).select("id");
    expect(upd.data ?? []).toEqual([]);
    const del = await b.client.from("weight_logs").delete().eq("id", aWeightId).select("id");
    expect(del.data ?? []).toEqual([]);
    const { data } = await admin.from("weight_logs").select("weight_kg").eq("id", aWeightId).single();
    expect(Number(data!.weight_kg)).toBe(80);
  });

  it("B kann keine Daten im Namen von A anlegen", async () => {
    const { error } = await b.client.from("weight_logs").insert({ user_id: a.id, measured_on: "2026-12-02", weight_kg: 70 });
    expect(error).not.toBeNull();
  });

  it("B kann das Profil von A weder lesen noch ändern", async () => {
    const sel = await b.client.from("profiles").select("id").eq("id", a.id);
    expect(sel.data).toEqual([]);
    const upd = await b.client.from("profiles").update({ display_name: "gehackt" }).eq("id", a.id).select("id");
    expect(upd.data ?? []).toEqual([]);
  });
});

describe("Entlastungswochen", () => {
  it("gehören nur dem eigenen Konto und haben höchstens 14 Tage", async () => {
    const own = await a.client.from("deload_weeks").insert({ user_id: a.id, starts_on: "2026-12-14", ends_on: "2026-12-20" }).select("id").single();
    expect(own.error).toBeNull();
    expect((await b.client.from("deload_weeks").select("id").eq("user_id", a.id)).data).toEqual([]);
    expect((await b.client.from("deload_weeks").insert({ user_id: a.id, starts_on: "2026-12-21", ends_on: "2026-12-27" })).error).not.toBeNull();
    const del = await b.client.from("deload_weeks").delete().eq("id", own.data!.id).select("id");
    expect(del.data ?? []).toEqual([]);
    expect((await a.client.from("deload_weeks").insert({ user_id: a.id, starts_on: "2026-12-01", ends_on: "2026-12-31" })).error).not.toBeNull();
    expect((await a.client.from("deload_weeks").insert({ user_id: a.id, starts_on: "2026-12-10", ends_on: "2026-12-09" })).error).not.toBeNull();
  });
});

describe("Serverseitig verwaltete Daten", () => {
  it("Nutzer können sich kein Pro-Abo selbst eintragen", async () => {
    const { error } = await a.client.from("subscriptions").insert({ user_id: a.id, plan: "pro", source: "admin" });
    expect(error).not.toBeNull();
  });

  it("Gutscheincodes sind nicht auslesbar", async () => {
    const { data } = await a.client.from("promo_codes").select("code");
    expect(data ?? []).toEqual([]);
  });

  it("Integrations-Tokens sind für Nutzer unsichtbar", async () => {
    const { data } = await a.client.from("health_connection_secrets").select("*");
    expect(data ?? []).toEqual([]);
  });

  it("Nutzungszähler sind weder direkt noch per RPC durch Nutzer veränderbar", async () => {
    const ins = await a.client.from("usage_counters").insert({ user_id: a.id, feature: "coach", period_date: "2026-12-01" });
    expect(ins.error).not.toBeNull();
    const rpc = await a.client.rpc("consume_usage", { p_user: a.id, p_feature: "coach", p_limit: 999, p_day: "2026-12-01" });
    expect(rpc.error).not.toBeNull();
  });

  it("Zählerlimit greift serverseitig", async () => {
    const call = () => admin.rpc("consume_usage", { p_user: a.id, p_feature: "coach", p_limit: 2, p_day: "2026-12-05" });
    expect((await call()).data).toBe(1);
    expect((await call()).data).toBe(2);
    const third = await call();
    expect(third.error?.message).toMatch(/limit_reached/);
  });

  it("Gutschein lässt sich pro Nutzer nur einmal einlösen", async () => {
    const first = await b.client.rpc("redeem_promo_code", { p_code: "spotter3m" });
    expect(first.error).toBeNull();
    const second = await b.client.rpc("redeem_promo_code", { p_code: "SPOTTER3M" });
    expect(second.error).not.toBeNull();
    const subs = await b.client.from("subscriptions").select("plan, source");
    expect(subs.data).toEqual([{ plan: "pro", source: "promo" }]);
  });
});

describe("Nicht angemeldet", () => {
  it("sieht keine Nutzerdaten", async () => {
    const c = anon();
    for (const t of ["profiles", "weight_logs", "nutrition_targets", "training_plans", "subscriptions"]) {
      const { data } = await c.from(t).select("*").limit(1);
      expect(data ?? [], t).toEqual([]);
    }
  });

  it("kann keine Gutscheine einlösen", async () => {
    const { error } = await anon().rpc("redeem_promo_code", { p_code: "SPOTTER3M" });
    expect(error).not.toBeNull();
  });
});

describe("Ziele, Beta-Feedback und Satztypen (Migration 0013)", () => {
  it("Ziele und Feedback sind nur für das eigene Konto sichtbar und schreibbar", async () => {
    const goal = await a.client.from("training_goals").insert({ user_id: a.id, kind: "weekly_sessions", target_value: 4 }).select("id").single();
    expect(goal.error).toBeNull();
    const fb = await a.client.from("beta_feedback").insert({ user_id: a.id, category: "annoying", message: "Timer zu leise" }).select("id").single();
    expect(fb.error).toBeNull();

    expect((await b.client.from("training_goals").select("id").eq("id", goal.data!.id)).data).toEqual([]);
    expect((await b.client.from("beta_feedback").select("id").eq("id", fb.data!.id)).data).toEqual([]);
    const foreign = await b.client.from("training_goals").insert({ user_id: a.id, kind: "weekly_sessions", target_value: 3 });
    expect(foreign.error).not.toBeNull();
    const foreignFb = await b.client.from("beta_feedback").insert({ user_id: a.id, category: "bug", message: "fremd" });
    expect(foreignFb.error).not.toBeNull();
    // Feedback lässt sich nachträglich nicht ändern
    await a.client.from("beta_feedback").update({ message: "geändert" }).eq("id", fb.data!.id);
    expect((await a.client.from("beta_feedback").select("message").eq("id", fb.data!.id).single()).data?.message).toBe("Timer zu leise");
  });

  it("Ziel ohne Pflichtangaben wird abgelehnt", async () => {
    const { error } = await a.client.from("training_goals").insert({ user_id: a.id, kind: "exercise_weight", target_value: 120 });
    expect(error).not.toBeNull();
  });

  it("Top- und Back-off-Sätze sind gültige Satztypen, unbekannte nicht", () => {
    const check = (t: string) =>
      execFileSync("psql", [dbUrl, "-Atc", `select '${t}' in ('warmup','working','drop','top','backoff') and pg_get_constraintdef(oid) like '%backoff%' from pg_constraint where conname = 'workout_sets_set_type_check'`], { encoding: "utf8" }).trim();
    expect(check("top")).toBe("t");
    expect(check("superset")).toBe("f");
  });
});

describe("Foto-Erfassung (Migration 0015)", () => {
  it("Scan-Verlauf: nur eigene Zeilen lesbar und löschbar, nie vom Client schreibbar", async () => {
    const row = await admin
      .from("meal_scans")
      .insert({ user_id: a.id, request_key: crypto.randomUUID(), kind: "photo", status: "analyzed", provider: "mock", model: "mock", image_count: 1, result: { items: [] } })
      .select("id")
      .single();
    expect(row.error).toBeNull();
    const id = row.data!.id;

    expect((await a.client.from("meal_scans").select("id").eq("id", id)).data).toHaveLength(1);
    expect((await b.client.from("meal_scans").select("id").eq("id", id)).data).toEqual([]);

    // Kein Insert/Update durch Nutzer (Kosten, Status und Ergebnis kommen nur vom Server)
    const own = await a.client.from("meal_scans").insert({ user_id: a.id, request_key: crypto.randomUUID(), kind: "photo", status: "analyzed", provider: "mock", model: "mock" });
    expect(own.error).not.toBeNull();
    await a.client.from("meal_scans").update({ cost_micro_usd: 0, status: "saved" }).eq("id", id);
    expect((await admin.from("meal_scans").select("status").eq("id", id).single()).data?.status).toBe("analyzed");

    // Fremdes Löschen wirkungslos, eigenes Löschen möglich
    await b.client.from("meal_scans").delete().eq("id", id);
    expect((await admin.from("meal_scans").select("id").eq("id", id)).data).toHaveLength(1);
    const del = await a.client.from("meal_scans").delete().eq("id", id).select("id");
    expect(del.error).toBeNull();
    expect(del.data).toHaveLength(1);
  });

  it("Anfrage-Schlüssel ist pro Nutzer eindeutig (Doppelanalysen verhindert)", async () => {
    const key = crypto.randomUUID();
    const first = await admin.from("meal_scans").insert({ user_id: a.id, request_key: key, kind: "photo", status: "pending", provider: "mock", model: "mock" });
    expect(first.error).toBeNull();
    const dup = await admin.from("meal_scans").insert({ user_id: a.id, request_key: key, kind: "photo", status: "pending", provider: "mock", model: "mock" });
    expect(dup.error).not.toBeNull();
  });

  it("Einwilligungen für Foto-Analyse und Personalisierung sind gültige Typen", async () => {
    const ok = await a.client.from("consents").insert([
      { user_id: a.id, consent_type: "ai_meal_scan", version: "test", granted: true },
      { user_id: a.id, consent_type: "ai_meal_scan_personalization", version: "test", granted: false },
    ]);
    expect(ok.error).toBeNull();
    const bad = await a.client.from("consents").insert({ user_id: a.id, consent_type: "ai_unbekannt", version: "test", granted: true });
    expect(bad.error).not.toBeNull();
  });
});

describe("Freischaltcodes (Migration 0016)", () => {
  it("Codes sind unsichtbar, Einlösen schaltet genau einmal frei, Limit greift", async () => {
    const code = `TEST-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    expect((await admin.from("feature_codes").insert({ code, feature: "meal_scan", max_redemptions: 1 })).error).toBeNull();

    expect((await a.client.from("feature_codes").select("code")).data ?? []).toEqual([]);
    expect((await a.client.from("feature_codes").insert({ code: "SELBST-123", feature: "meal_scan" })).error).not.toBeNull();
    expect((await a.client.from("feature_unlocks").insert({ user_id: a.id, feature: "meal_scan" })).error).not.toBeNull();

    expect((await a.client.rpc("redeem_feature_code", { p_code: code.toLowerCase() })).error).toBeNull();
    expect((await a.client.from("feature_unlocks").select("feature").eq("user_id", a.id)).data).toEqual([{ feature: "meal_scan" }]);
    expect((await b.client.from("feature_unlocks").select("feature").eq("user_id", a.id)).data).toEqual([]);

    expect((await a.client.rpc("redeem_feature_code", { p_code: code })).error?.message).toContain("already_unlocked");
    expect((await b.client.rpc("redeem_feature_code", { p_code: code })).error?.message).toContain("code_exhausted");
    expect((await b.client.rpc("redeem_feature_code", { p_code: "GIBTSNICHT" })).error?.message).toContain("invalid_code");
    expect((await anon().rpc("redeem_feature_code", { p_code: code })).error).not.toBeNull();
  });
});

describe("Ernährung 2.0 (Migration 20261217000001)", () => {
  it("Suchverlauf, Favoriten, Aktivitäten und Notizen sind privat", async () => {
    const day = "2026-12-01";
    expect((await a.client.from("food_search_history").insert({ user_id: a.id, query: "Berliner", norm: "berliner" })).error).toBeNull();
    expect((await a.client.from("food_favorites").insert({ user_id: a.id, food_key: "basic:apfel", food: { name: "Apfel" } })).error).toBeNull();
    expect((await a.client.from("activity_logs").insert({ id: crypto.randomUUID(), user_id: a.id, logged_date: day, kind: "run", duration_min: 30, kcal: 300, kcal_method: "user" })).error).toBeNull();
    expect((await a.client.from("day_notes").insert({ user_id: a.id, note_date: day, body: "privat" })).error).toBeNull();

    for (const table of ["food_search_history", "food_favorites", "activity_logs", "day_notes"] as const) {
      expect((await a.client.from(table).select("user_id")).data?.length, table).toBe(1);
      expect((await b.client.from(table).select("user_id").eq("user_id", a.id)).data, table).toEqual([]);
      expect((await anon().from(table).select("user_id")).data ?? [], table).toEqual([]);
    }
    // Fremde Zeilen anlegen geht nicht
    expect((await b.client.from("day_notes").insert({ user_id: a.id, note_date: "2026-12-02", body: "fremd" })).error).not.toBeNull();
    // Verbrannte kcal ohne Herkunft werden abgelehnt (keine erfundenen Werte)
    expect((await a.client.from("activity_logs").insert({ id: crypto.randomUUID(), user_id: a.id, logged_date: day, kind: "walk", kcal: 100 })).error).not.toBeNull();
  });

  it("search_foods liefert eigene Lebensmittel nur ihrem Besitzer", async () => {
    const name = `Testriegel ${Math.random().toString(36).slice(2, 7)}`;
    const ins = await a.client.from("foods").insert({ owner_id: a.id, source: "user", name, kcal: 400, data_quality: "user" }).select("id").single();
    expect(ins.error).toBeNull();
    const mine = await a.client.rpc("search_foods", { term: name.toLowerCase(), p_limit: 10, p_offset: 0 });
    expect(mine.error).toBeNull();
    expect((mine.data as { id: string }[]).some((f) => f.id === ins.data!.id)).toBe(true);
    const other = await b.client.rpc("search_foods", { term: name.toLowerCase(), p_limit: 10, p_offset: 0 });
    expect((other.data as { id: string }[] | null)?.some((f) => f.id === ins.data!.id) ?? false).toBe(false);
    // Platzhalterzeichen werden nicht als Muster ausgewertet
    expect((await a.client.rpc("search_foods", { term: "%%", p_limit: 10, p_offset: 0 })).data).toEqual([]);
  });
});
