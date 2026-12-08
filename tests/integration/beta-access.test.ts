import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Migration 0020: geschlossene Beta (Einladungscodes, Höchstzahl, Prüfung in der Datenbank),
 * Verwaltungsfunktionen nur für Admins, Feedback 2.0, Fehlerprotokoll nur über den Server.
 * Läuft seriell (fileParallelism: false); die Einstellung wird am Ende zurückgesetzt.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const anon = () => createClient(url, publishable, { auth: { persistSession: false } });
const password = "Sicher-Passwort-123";
const mail = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;

async function confirmedUser(prefix: string, appMeta: Record<string, unknown> = {}) {
  const email = mail(prefix);
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: appMeta });
  if (error) throw error;
  const client = anon();
  await client.auth.signInWithPassword({ email, password });
  return { client, id: data.user!.id };
}

let original: { invite_required: boolean; max_members: number | null };
let boss: Awaited<ReturnType<typeof confirmedUser>>;

beforeAll(async () => {
  original = (await admin.from("beta_settings").select("invite_required, max_members").single()).data!;
  boss = await confirmedUser("beta-admin", { beta_bypass: true });
  await admin.from("app_admins").insert({ user_id: boss.id });
});

afterAll(async () => {
  await admin.from("beta_settings").update(original).eq("id", true);
});

describe("Geschlossene Beta", () => {
  it("ohne Code ist die Registrierung bei aktivem Einladungszwang gesperrt – auch direkt über die Auth-API", async () => {
    await admin.from("beta_settings").update({ invite_required: true, max_members: null }).eq("id", true);
    expect((await anon().rpc("beta_invite_status", { p_code: "" })).data).toBe("invalid");
    const { error } = await anon().auth.signUp({ email: mail("beta-nocode"), password });
    expect(error).not.toBeNull();
    const forged = await anon().auth.signUp({ email: mail("beta-forged"), password, options: { data: { beta_invite_code: "BETA-FAKE-FAKE-FAKE" } } });
    expect(forged.error).not.toBeNull();
  });

  it("gültiger Code: Registrierung klappt, Konto ist markiert, Code ist danach verbraucht", async () => {
    await admin.from("beta_settings").update({ invite_required: true, max_members: null }).eq("id", true);
    const { data: codes, error } = await boss.client.rpc("admin_create_beta_invites", { p_count: 1, p_max_uses: 1, p_valid_days: 30, p_note: "Test" });
    expect(error).toBeNull();
    const code = (codes as string[])[0];
    expect(code).toMatch(/^BETA-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect((await anon().rpc("beta_invite_status", { p_code: code.toLowerCase() })).data).toBe("ok");
    const email = mail("beta-invited");
    const res = await anon().auth.signUp({ email, password, options: { data: { beta_invite_code: code } } });
    expect(res.error).toBeNull();
    const member = await admin.from("beta_members").select("source, invite_code").eq("user_id", res.data.user!.id).single();
    expect(member.data).toEqual({ source: "invite", invite_code: code });
    expect((await anon().rpc("beta_invite_status", { p_code: code })).data).toBe("invalid");
    const again = await anon().auth.signUp({ email: mail("beta-reuse"), password, options: { data: { beta_invite_code: code } } });
    expect(again.error).not.toBeNull();
  });

  it("Höchstzahl erreicht: Status „full“, Registrierung abgelehnt; gesperrte Codes gelten nicht", async () => {
    const { count } = await admin.from("beta_members").select("user_id", { count: "exact", head: true }).eq("active", true).neq("source", "admin");
    await admin.from("beta_settings").update({ invite_required: true, max_members: count! }).eq("id", true);
    const code = ((await boss.client.rpc("admin_create_beta_invites", { p_count: 1, p_max_uses: 5 })).data as string[])[0];
    expect((await anon().rpc("beta_invite_status", { p_code: code })).data).toBe("full");
    expect((await anon().auth.signUp({ email: mail("beta-full"), password, options: { data: { beta_invite_code: code } } })).error).not.toBeNull();
    await admin.from("beta_settings").update({ max_members: null }).eq("id", true);
    await boss.client.rpc("admin_set_beta_invite_active", { p_code: code, p_active: false });
    expect((await anon().rpc("beta_invite_status", { p_code: code })).data).toBe("invalid");
  });

  it("offene Registrierung: kein Code nötig, Konto als „open“ markiert", async () => {
    await admin.from("beta_settings").update({ invite_required: false }).eq("id", true);
    expect((await anon().rpc("beta_invite_status", { p_code: "" })).data).toBe("open");
    const res = await anon().auth.signUp({ email: mail("beta-open"), password });
    expect(res.error).toBeNull();
    expect((await admin.from("beta_members").select("source").eq("user_id", res.data.user!.id).single()).data?.source).toBe("open");
  });

  it("Verwaltungsfunktionen und Einstellungen nur für Admins; Tester sehen nur die eigene Mitgliedschaft", async () => {
    const tester = await confirmedUser("beta-tester");
    for (const [fn, args] of [
      ["admin_create_beta_invites", { p_count: 1 }],
      ["admin_update_beta_settings", { p_invite_required: false, p_max_members: 999 }],
      ["admin_beta_access", {}],
      ["admin_beta_metrics", {}],
      ["admin_feedback", {}],
      ["admin_app_errors", {}],
    ] as const) {
      const r = await tester.client.rpc(fn, args);
      expect(r.error, fn).not.toBeNull();
    }
    expect((await tester.client.rpc("is_app_admin")).data).toBe(false);
    expect((await tester.client.from("beta_invites").select("code")).data).toEqual([]);
    expect((await tester.client.from("beta_settings").select("*")).data).toEqual([]);
    const own = await tester.client.from("beta_members").select("user_id");
    expect(own.data).toEqual([{ user_id: tester.id }]);
    expect((await tester.client.from("beta_members").update({ active: false }).eq("user_id", tester.id).select()).data ?? []).toEqual([]);
    const metrics = await boss.client.rpc("admin_beta_metrics");
    expect(metrics.error).toBeNull();
    expect(metrics.data).toHaveProperty("funnel.registered");
    expect(metrics.data).toHaveProperty("retention");
  });
});

describe("Feedback und Fehlerprotokoll", () => {
  it("Feedback mit neuen Feldern; fremde Zeilen unsichtbar; Admin sieht es ohne E-Mail-Adresse", async () => {
    const a = await confirmedUser("fb-a");
    const b = await confirmedUser("fb-b");
    const ins = await a.client.from("beta_feedback").insert({
      user_id: a.id,
      category: "missing_food",
      message: "Skyr von Marke X fehlt",
      details: "Barcode 4000000000000",
      area: "nutrition",
      tech_info: { agent: "Android Chrome", online: true },
    });
    expect(ins.error).toBeNull();
    expect((await b.client.from("beta_feedback").select("id")).data).toEqual([]);
    const list = (await boss.client.rpc("admin_feedback", { p_limit: 50 })).data as Record<string, unknown>[];
    const mine = list.find((f) => f.message === "Skyr von Marke X fehlt")!;
    expect(mine.reporter).toMatch(/^[0-9a-f]{8}$/);
    expect(JSON.stringify(mine)).not.toContain("@example.com");
    expect((await boss.client.rpc("admin_set_feedback_status", { p_id: mine.id, p_status: "planned" })).error).toBeNull();
    expect((await a.client.rpc("admin_set_feedback_status", { p_id: mine.id, p_status: "done" })).error).not.toBeNull();
  });

  it("Rate-Limit: höchstens 20 Rückmeldungen pro Stunde", async () => {
    const a = await confirmedUser("fb-limit");
    const rows = Array.from({ length: 20 }, (_, i) => ({ user_id: a.id, category: "general", message: `Feedback ${i}` }));
    expect((await a.client.from("beta_feedback").insert(rows)).error).toBeNull();
    const over = await a.client.from("beta_feedback").insert({ user_id: a.id, category: "general", message: "eins zu viel" });
    expect(over.error?.message).toContain("feedback_rate_limited");
  });

  it("Screenshots: nur in den eigenen Ordner, fremde nicht lesbar, Admin darf lesen", async () => {
    const a = await confirmedUser("fb-shot-a");
    const b = await confirmedUser("fb-shot-b");
    const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" });
    const path = `${a.id}/${crypto.randomUUID()}.png`;
    expect((await a.client.storage.from("feedback").upload(path, png, { contentType: "image/png" })).error).toBeNull();
    expect((await a.client.storage.from("feedback").upload(`${b.id}/${crypto.randomUUID()}.png`, png, { contentType: "image/png" })).error).not.toBeNull();
    expect((await b.client.storage.from("feedback").download(path)).error).not.toBeNull();
    expect((await boss.client.storage.from("feedback").createSignedUrl(path, 60)).error).toBeNull();
  });

  it("Fehlerprotokoll und Produktereignisse: nur Server schreibt Fehler, app_open höchstens einmal je Tag", async () => {
    const a = await confirmedUser("err-a");
    expect((await a.client.from("app_errors").insert({ source: "client", kind: "js_error", message: "x" })).error).not.toBeNull();
    expect((await anon().from("app_errors").insert({ source: "client", kind: "js_error", message: "x" })).error).not.toBeNull();
    expect((await a.client.from("app_errors").select("id")).data).toEqual([]);
    expect((await admin.from("app_errors").insert({ source: "server", kind: "action_failed", message: "test" })).error).toBeNull();
    expect((await a.client.rpc("mark_app_open")).error).toBeNull();
    expect((await a.client.rpc("mark_app_open")).error).toBeNull();
    const opens = await admin.from("product_events").select("id").eq("user_id", a.id).eq("event", "app_open");
    expect(opens.data).toHaveLength(1);
    expect((await a.client.from("product_events").insert({ user_id: a.id, event: "beliebig" })).error).not.toBeNull();
  });
});
