import { openUnit } from "./workout-helpers";
import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, next } from "./helpers";

test.describe("Zugang", () => {
  test("nicht angemeldet → Willkommensseite @mobile @desktop", async ({ page }) => {
    await page.goto("/training");
    await expect(page).toHaveURL(/\/welcome$/);
    await expect(page.getByRole("heading", { name: "Spotter" })).toBeVisible();
  });

  test("Registrierung fordert E-Mail-Bestätigung an", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("E-Mail", { exact: true }).fill(`signup-${Date.now()}@example.com`);
    await page.getByLabel("Passwort").fill("Sicher-Passwort-123");
    await page.getByRole("button", { name: "Konto erstellen" }).click();
    await expect(page.getByText(/Akzeptiere Nutzungsbedingungen/i)).toBeVisible();
    // E-Mail bleibt nach Fehler erhalten, Passwort wird bewusst geleert
    await expect(page.getByLabel("E-Mail", { exact: true })).toHaveValue(/signup-/);
    await page.getByLabel("Passwort").fill("Sicher-Passwort-123");
    await page.getByRole("checkbox", { name: /Nutzungsbedingungen/ }).check();
    // Newsletter ist freiwillig und nicht vorausgewählt.
    await expect(page.getByRole("checkbox", { name: /Newsletter/ })).not.toBeChecked();
    await page.getByRole("button", { name: "Konto erstellen" }).click();
    await expect(page.getByText(/Bestätige deine Adresse/)).toBeVisible();
  });

  test("Newsletter-Häkchen bei Registrierung wird mit Zeitpunkt und Version gespeichert", async ({ page }) => {
    const email = `newsletter-${Date.now()}@example.com`;
    await page.goto("/signup");
    await page.getByLabel("E-Mail", { exact: true }).fill(email);
    await page.getByLabel("Passwort").fill("Sicher-Passwort-123");
    await page.getByRole("checkbox", { name: /Newsletter/ }).check();
    await page.getByRole("button", { name: "Konto erstellen" }).click();
    // Fehler (Bedingungen fehlen) lässt die Newsletter-Wahl stehen.
    await expect(page.getByText(/Akzeptiere Nutzungsbedingungen/i)).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /Newsletter/ })).toBeChecked();
    await page.getByLabel("Passwort").fill("Sicher-Passwort-123");
    await page.getByRole("checkbox", { name: /Nutzungsbedingungen/ }).check();
    await page.getByRole("button", { name: "Konto erstellen" }).click();
    await expect(page.getByText(/Bestätige deine Adresse/)).toBeVisible();
    const db = admin();
    const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
    const user = users.users.find((u) => u.email === email)!;
    const { data: rows } = await db.from("consents").select("granted, version, created_at").eq("user_id", user.id).eq("consent_type", "newsletter");
    expect(rows).toHaveLength(1);
    expect(rows![0].granted).toBe(true);
    expect(rows![0].version).toMatch(/newsletter/);
  });

  test("Newsletter im Profil an- und abmelden @mobile", async ({ page }) => {
    const u = await createConfirmedUser("newsletter-profil");
    await login(page, u.email, u.password);
    await page.goto("/profile#newsletter");
    const box = page.getByRole("checkbox", { name: /Newsletter/ });
    await expect(box).not.toBeChecked();
    await box.check();
    await expect(page.getByText("Angemeldet. Danke!")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("checkbox", { name: /Newsletter/ })).toBeChecked();
    await expect(page.getByText(/Eingewilligt am/)).toBeVisible();
    await page.getByRole("checkbox", { name: /Newsletter/ }).uncheck();
    await expect(page.getByText(/Abgemeldet/)).toBeVisible();
    const { data: rows } = await admin().from("consents").select("granted").eq("user_id", u.id).eq("consent_type", "newsletter").order("created_at");
    expect(rows!.map((r) => r.granted)).toEqual([true, false]);
  });

  test("falsches Passwort zeigt verständlichen Fehler", async ({ page }) => {
    const u = await createConfirmedUser();
    await login(page, u.email, "falsch-falsch", { expectSuccess: false });
    await expect(page.getByText("E-Mail oder Passwort ist falsch.")).toBeVisible();
  });
});

test("Onboarding → Plan mit Prioritäten → Training → Gewicht → Profil @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser();
  await login(page, u.email, u.password);
  await expect(page).toHaveURL(/\/onboarding$/);

  // 1 Ziel
  await next(page);
  await expect(page.getByText("Bitte wähle ein Hauptziel.")).toBeVisible();
  await page.getByRole("radio", { name: /Muskelaufbau/ }).click();
  await next(page);

  // 2 Körper – Minderjährige werden abgelehnt
  await page.getByLabel("Wie sollen wir dich nennen?").fill("Alex");
  await page.getByLabel("Geburtsjahr").fill(String(new Date().getFullYear() - 16));
  await page.getByLabel("Größe (cm)").fill("180");
  await page.getByLabel("Gewicht (kg)").fill("82,5");
  await next(page);
  await expect(page.getByText(/an Erwachsene ab 18/)).toBeVisible();
  await page.getByLabel("Geburtsjahr").fill("1994");
  await next(page);

  // 3 Alltag
  await page.getByRole("radio", { name: /Leicht aktiv/ }).click();
  await next(page);

  // 4 Training
  await page.getByRole("radio", { name: /Fortgeschritten/ }).click();
  await page.getByRole("radiogroup", { name: "Trainingstage" }).getByRole("radio", { name: "4" }).click();
  await next(page);

  // 5 Schwerpunkte
  await page.getByRole("checkbox", { name: "Brust" }).click();
  await page.getByRole("checkbox", { name: "Schultern" }).click();
  await page.getByLabel("Übungen, die du nicht machen möchtest suchen").fill("kreuzheben");
  await page.getByRole("button", { name: "Kreuzheben", exact: true }).click();
  await next(page);

  // Reload mitten im Onboarding verliert keine Daten
  await page.reload();
  await expect(page.getByText("Deine bisherigen Angaben wurden wiederhergestellt.")).toBeVisible();

  // 6 Ernährung
  await expect(page.getByText("Wie schnell möchtest du zunehmen?")).toBeVisible();
  await next(page);

  // 7 Abschluss
  await page.getByRole("button", { name: "Plan erstellen" }).click();
  await expect(page.getByText("Bitte bestätige die Einwilligung.")).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Plan erstellen" }).click();

  await expect(page).toHaveURL(/\/training\?welcome=1/, { timeout: 15000 });
  await expect(page.getByText("Deine Strategie")).toBeVisible();
  await expect(page.getByText(/Priorität Brust, Schultern/)).toBeVisible();
  await expect(page.getByText(/Alex/)).toBeVisible();

  // Gewicht eintragen (Fortschritt · Gewicht)
  await page.getByRole("link", { name: "Fortschritt" }).first().click();
  await page.getByRole("tab", { name: "Gewicht" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Gewicht eintragen" }).click();
  await page.getByLabel("Gewicht in kg").fill("82,1");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();

  // Trainingsplan
  await page.getByRole("link", { name: "Training" }).first().click();
  await expect(page.locator("#units").filter({ visible: true })).toContainText("Oberkörper / Unterkörper");
  // Übungsdetails (inkl. Priorität) stehen in der Tagesansicht
  const view = await openUnit(page, 0);
  await expect(view.getByText("Priorität", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Kreuzheben", { exact: true })).toHaveCount(0);
  await view.getByRole("button", { name: "Zurück zur Übersicht" }).click();
  await expect(view).toHaveCount(0);

  // DB-Prüfung: Plan gespeichert, ausgeschlossene Übung fehlt, Priorität vorhanden
  const db = admin();
  const { data: rows } = await db.from("planned_exercises").select("exercise_id, is_priority").eq("user_id", u.id);
  expect(rows!.length).toBeGreaterThan(10);
  expect(rows!.some((r) => r.exercise_id === "deadlift")).toBe(false);
  expect(rows!.some((r) => r.is_priority)).toBe(true);

  // Ernährung erklärt das Ziel
  await page.getByRole("link", { name: "Ernährung" }).first().click();
  await page.getByRole("link", { name: "Ziele und Einstellungen" }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: "Tagesziel" }).filter({ visible: true })).toBeVisible();
  await page.locator("summary", { hasText: /^Berechnung$/ }).filter({ visible: true }).press("Enter");
  await expect(page.getByText(/Mifflin-St Jeor/)).toBeVisible();

  // Fortschritt: Gewicht im Verlauf wiederfinden
  await page.getByRole("link", { name: "Fortschritt" }).first().click();
  await page.getByRole("tab", { name: "Gewicht" }).filter({ visible: true }).click();
  await expect(page.locator("#weight").filter({ visible: true }).getByText("82,1").first()).toBeVisible();

  // Profil: Gutschein + Export
  await page.getByRole("link", { name: "Profil und Einstellungen" }).click();
  await page.getByText("Freischaltcode einlösen").click();
  await page.getByLabel("Gutscheincode").fill("spotter3m");
  await page.getByRole("button", { name: "Einlösen" }).click();
  await expect(page.getByText(/Spotter Pro ist aktiv bis/)).toBeVisible();
  await page.getByLabel("Gutscheincode").fill("SPOTTER3M");
  await page.getByRole("button", { name: "Einlösen" }).click();
  await expect(page.getByText("Du hast diesen Code bereits eingelöst.")).toBeVisible();

  const res = await page.request.get("/api/export");
  expect(res.status()).toBe(200);
  const json = await res.json();
  expect(json.weight_logs.length).toBeGreaterThanOrEqual(1);
  expect(json.training_plans.length).toBe(1);
  expect(json.promo_redemptions).toHaveLength(1);
  // Nur eigene Übungen/Lebensmittel, nicht der Katalog
  expect(json.own_exercises).toEqual([]);
  expect(json.own_foods).toEqual([]);
  for (const t of ["user_food_portions", "coach_recommendations"]) expect(Array.isArray(json[t])).toBe(true);

  // Abmelden
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/welcome/);
});

test("Angaben ändern erstellt neuen Plan, alter bleibt erhalten", async ({ page }) => {
  const u = await createConfirmedUser();
  await login(page, u.email, u.password);
  await page.getByRole("radio", { name: /Kraftsteigerung/ }).click();
  await next(page);
  await page.getByLabel("Wie sollen wir dich nennen?").fill("Sam");
  await page.getByLabel("Geburtsjahr").fill("1990");
  await page.getByLabel("Größe (cm)").fill("170");
  await page.getByLabel("Gewicht (kg)").fill("70");
  await next(page);
  await page.getByRole("radio", { name: /Überwiegend sitzend/ }).click();
  await next(page);
  await page.getByRole("radio", { name: /Einsteiger/ }).click();
  await next(page);
  await next(page);
  await next(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Plan erstellen" }).click();
  await expect(page).toHaveURL(/\/training/, { timeout: 15000 });

  await page.goto("/onboarding?edit=1");
  // Bearbeiten startet beim Ziel, vorhandene Angaben sind vorbelegt
  await expect(page.getByRole("radio", { name: /Kraftsteigerung/ })).toBeChecked();
  await next(page);
  await expect(page.getByLabel("Wie sollen wir dich nennen?")).toHaveValue("Sam");
  for (let i = 0; i < 3; i++) await next(page);
  await page.getByRole("checkbox", { name: "Beine" }).or(page.getByRole("checkbox", { name: "Oberschenkel vorne" })).click();
  await next(page);
  await next(page);
  // Vorschau vor dem Aktivieren: alter Plan bleibt aktiv, bis bestätigt wird.
  const preview = page.getByRole("region", { name: "Vorschau deines Plans" });
  await expect(preview).toBeVisible();
  await expect(preview.getByText(/rudern|Latziehen|Klimmz/i).first()).toBeVisible();
  const { data: before } = await admin().from("training_plans").select("id").eq("user_id", u.id);
  expect(before).toHaveLength(1);
  await page.getByRole("checkbox", { name: /Ich willige ein/ }).check();
  await page.getByRole("button", { name: "Neuen Plan aktivieren" }).click();
  await expect(page).toHaveURL(/\/training\?updated=1/, { timeout: 15000 });

  const { data: plans } = await admin().from("training_plans").select("is_active").eq("user_id", u.id);
  expect(plans).toHaveLength(2);
  expect(plans!.filter((p) => p.is_active)).toHaveLength(1);
});

test("Übungssuche findet deutsche und englische Begriffe @mobile", async ({ page }) => {
  const u = await createConfirmedUser();
  await login(page, u.email, u.password);
  await page.goto("/training/exercises");
  await page.getByLabel("Übung suchen").fill("bench press");
  await expect(page.getByRole("link", { name: /Bankdrücken \(Langhantel\)/ }).first()).toBeVisible();
  await page.getByLabel("Übung suchen").fill("bnakdrücken");
  await page.getByRole("link", { name: /Bankdrücken \(Langhantel\)/ }).first().click();
  await expect(page.getByRole("heading", { name: "Bankdrücken (Langhantel)" })).toBeVisible();
  await expect(page.getByText("Häufige Fehler")).toBeVisible();
});
