import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

/** Migration 0019: Newsletter-Einwilligung aus der Registrierung, Widerruf, Auswertung nur für service_role. */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

async function newUser(prefix: string, metadata: Record<string, unknown> = {}) {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: "Sicher-Passwort-123", email_confirm: true, user_metadata: metadata });
  if (error) throw error;
  const client = createClient(url, publishable, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email, password: "Sicher-Passwort-123" });
  return { client, id: data.user!.id, email };
}

const newsletterRows = async (id: string) =>
  (await admin.from("consents").select("granted, version").eq("user_id", id).eq("consent_type", "newsletter").order("created_at")).data ?? [];

describe("Newsletter-Einwilligung", () => {
  it("Registrierung mit Häkchen legt eine Zustimmung mit Version an, ohne Häkchen keine Zeile", async () => {
    const yes = await newUser("nl-yes", { newsletter_opt_in: true, newsletter_consent_version: "2026-12-newsletter-1" });
    const no = await newUser("nl-no");
    expect(await newsletterRows(yes.id)).toEqual([{ granted: true, version: "2026-12-newsletter-1" }]);
    expect(await newsletterRows(no.id)).toEqual([]);
  });

  it("Widerruf durch die Person selbst, fremde Zeilen nicht schreibbar", async () => {
    const a = await newUser("nl-a", { newsletter_opt_in: true, newsletter_consent_version: "v" });
    const b = await newUser("nl-b");
    const revoke = await a.client.from("consents").insert({ user_id: a.id, consent_type: "newsletter", version: "v", granted: false });
    expect(revoke.error).toBeNull();
    const foreign = await a.client.from("consents").insert({ user_id: b.id, consent_type: "newsletter", version: "v", granted: true });
    expect(foreign.error).not.toBeNull();
    expect((await newsletterRows(a.id)).map((r) => r.granted)).toEqual([true, false]);
    expect(await newsletterRows(b.id)).toEqual([]);
  });

  it("Abonnentenliste: nur aktuelle Zustimmungen, nur für service_role", async () => {
    const on = await newUser("nl-on", { newsletter_opt_in: true, newsletter_consent_version: "v" });
    const off = await newUser("nl-off", { newsletter_opt_in: true, newsletter_consent_version: "v" });
    await off.client.from("consents").insert({ user_id: off.id, consent_type: "newsletter", version: "v", granted: false });
    const { data, error } = await admin.rpc("newsletter_subscribers");
    expect(error).toBeNull();
    const emails = (data as { email: string }[]).map((r) => r.email);
    expect(emails).toContain(on.email);
    expect(emails).not.toContain(off.email);
    const denied = await on.client.rpc("newsletter_subscribers");
    expect(denied.error).not.toBeNull();
    const anon = await createClient(url, publishable, { auth: { persistSession: false } }).rpc("newsletter_subscribers");
    expect(anon.error).not.toBeNull();
  });
});
