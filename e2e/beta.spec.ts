import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

/**
 * Closed Beta (Migration 0020): Registrierung mit Einladungslink, Feedback mit Screenshot, Verwaltung nur für Admins.
 * Die Beta-Einstellung wird je Test gesetzt und immer zurückgesetzt (andere Tests registrieren offen).
 */
async function withInviteRequired<T>(fn: () => Promise<T>): Promise<T> {
  const db = admin();
  const { data: before } = await db.from("beta_settings").select("invite_required, max_members").single();
  await db.from("beta_settings").update({ invite_required: true, max_members: null }).eq("id", true);
  try {
    return await fn();
  } finally {
    await db.from("beta_settings").update(before!).eq("id", true);
  }
}

async function newInvite(): Promise<string> {
  const code = `BETA-E2E-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;
  const { error } = await admin().from("beta_invites").insert({ code, max_uses: 1 });
  if (error) throw error;
  return code;
}

test("Registrierung nur mit gültigem Einladungscode, Code aus dem Link vorausgefüllt @mobile", async ({ page }) => {
  await withInviteRequired(async () => {
    await page.goto("/signup");
    await page.getByLabel("E-Mail", { exact: true }).fill(`beta-ui-${Date.now()}@example.com`);
    await page.getByLabel("Passwort").fill("Sicher-Passwort-123");
    await page.getByRole("checkbox", { name: /Nutzungsbedingungen/ }).check();
    await page.getByRole("button", { name: "Konto erstellen" }).click();
    await expect(page.getByText(/Bitte gib deinen Einladungscode ein/)).toBeVisible();

    await page.getByLabel("Einladungscode").fill("BETA-0000-0000-0000");
    await page.getByLabel("Passwort").fill("Sicher-Passwort-123");
    await page.getByRole("checkbox", { name: /Nutzungsbedingungen/ }).check();
    await page.getByRole("button", { name: "Konto erstellen" }).click();
    await expect(page.getByText(/ungültig, abgelaufen oder bereits verwendet/)).toBeVisible();

    const code = await newInvite();
    const email = `beta-ui-ok-${Date.now()}@example.com`;
    await page.goto(`/signup?code=${code.toLowerCase()}`);
    await expect(page.getByLabel("Einladungscode")).toHaveValue(code);
    await page.getByLabel("E-Mail", { exact: true }).fill(email);
    await page.getByLabel("Passwort").fill("Sicher-Passwort-123");
    await page.getByRole("checkbox", { name: /Nutzungsbedingungen/ }).check();
    await page.getByRole("button", { name: "Konto erstellen" }).click();
    await expect(page.getByText(/Bestätige deine Adresse/)).toBeVisible();
    const { data } = await admin().from("beta_invites").select("used_count").eq("code", code).single();
    expect(data?.used_count).toBe(1);
  });
});

test("Feedback geben: Kategorie, Beschreibung, Screenshot und technische Angaben @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("beta-feedback");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training");
  await page.goto("/profile");
  await page.getByRole("link", { name: /Feedback geben/ }).click();
  await expect(page.getByRole("heading", { name: "Feedback geben" })).toBeVisible();
  await page.getByRole("radio", { name: "Fehlendes Lebensmittel melden" }).click();
  await page.getByLabel("Kurze Beschreibung").fill("Skyr Vanille von Marke X fehlt");
  await page.getByLabel(/Ausführliche Beschreibung/).fill("Barcode-Suche findet nichts.");
  await page.getByLabel(/Betroffener Bereich/).selectOption("nutrition");
  // 1×1-PNG als Screenshot
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.getByTestId("feedback-screenshot").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: png });
  await expect(page.getByAltText("Ausgewählter Screenshot")).toBeVisible();
  await page.getByRole("checkbox", { name: /Technische Angaben mitsenden/ }).check();
  await page.getByRole("button", { name: "Feedback senden" }).click();
  await expect(page.getByText("Danke, dein Feedback ist angekommen.")).toBeVisible({ timeout: 15000 });

  const { data } = await admin().from("beta_feedback").select("category, message, details, area, app_version, tech_info, screenshot_path").eq("user_id", u.id).single();
  expect(data).toMatchObject({ category: "missing_food", message: "Skyr Vanille von Marke X fehlt", details: "Barcode-Suche findet nichts.", area: "nutrition" });
  expect(data!.app_version).toMatch(/^\d+\.\d+\.\d+/);
  expect(data!.screenshot_path).toMatch(new RegExp(`^${u.id}/.+\\.jpg$`));
  expect(Object.keys(data!.tech_info as object).sort()).toEqual(["agent", "colorScheme", "language", "online", "pixelRatio", "screen", "serviceWorker", "standalone", "timezone", "viewport"]);
});

test("Fehlerseite ohne Technik, Fehlerbericht landet bereinigt im Protokoll @mobile", async ({ page }) => {
  const u = await createConfirmedUser("beta-telemetry");
  await login(page, u.email, u.password);
  // Ohne Onboarding leitet /today (gestreamt, also im Browser) um; das würde evaluate mitten im fetch abbrechen.
  await page.goto("/onboarding");
  const status = await page.evaluate(async () => {
    const r = await fetch("/api/telemetry", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "js_error", message: "TypeError: x of anna@example.com", area: "/today", digest: null, appVersion: "test", deviceId: crypto.randomUUID() }),
    });
    return r.status;
  });
  expect(status).toBe(204);
  await expect
    .poll(async () => (await admin().from("app_errors").select("message").eq("app_version", "test").order("created_at", { ascending: false }).limit(1)).data?.[0]?.message)
    .toBe("TypeError: x of [email]");
});

test("Beta-Verwaltung nur für Admins @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("beta-nonadmin");
  await login(page, u.email, u.password);
  await page.goto("/profile");
  await expect(page.getByRole("link", { name: /Beta-Verwaltung/ })).toHaveCount(0);
  // Seite streamt (Suspense) → kein 404-Statuscode, aber „nicht gefunden“ statt Inhalt.
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Beta-Verwaltung" })).toHaveCount(0);

  await admin().from("app_admins").insert({ user_id: u.id });
  await page.goto("/profile");
  await page.getByRole("link", { name: /Beta-Verwaltung/ }).click();
  await expect(page.getByRole("heading", { name: "Beta-Verwaltung" })).toBeVisible();
  await page.getByLabel("Anzahl").fill("2");
  await page.getByRole("button", { name: "Codes erstellen" }).click();
  await expect(page.getByText(/\/signup\?code=BETA-/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /Kennzahlen/ })).toBeVisible();
  const csv = await page.request.get("/api/admin/feedback");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("created_at;category;status;message");
});
