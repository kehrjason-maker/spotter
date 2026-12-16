import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, next, onboard } from "./helpers";
import { openDay, unitRow } from "./workout-helpers";

/**
 * Regressionstests zum Betatest vom 10.12.2026 (Plan-Import): Auffindbarkeit, Anzeige nach dem Import,
 * Equipment-Prüfung im Studio, Speichern/Aktivieren, Training direkt starten.
 */

// Genau die fünf Übungen, bei denen im Betatest „fehlendes Equipment“ gemeldet wurde.
const BETA_PLAN = `Beine A
Hip Thrust Maschine 3x10
Bulgarische Kniebeuge 3x10
Beinstrecker 3x12

Beine B
Beinbeuger sitzend 3x12
Rückenstrecker / Hyperextension 3x15
Beinstrecker 2x15`;

async function plansOf(userId: string) {
  const { data } = await admin().from("training_plans").select("id, name, is_active, source").eq("user_id", userId).order("created_at");
  return data ?? [];
}

async function importText(page: Page, text: string, name: string) {
  await page.getByRole("tab", { name: "Text" }).click();
  await page.getByLabel("Trainingsplan als Text").fill(text);
  await page.getByRole("button", { name: "Plan prüfen" }).click();
  await expect(page.getByText("Erkannte Quelle: Eingefügter Text")).toBeVisible({ timeout: 15000 });
  await page.getByLabel("Name des Plans").fill(name);
}

const visible = (page: Page, selector: string) => page.locator(selector).filter({ visible: true });

test("Betatest: Import bei aktivem Plan im Studio mit Knie-Einschränkung, sofort überall aktiv und startbar @mobile @desktop", async ({ page }, info) => {
  test.setTimeout(150_000);
  const u = await createConfirmedUser("imp-beta");
  await login(page, u.email, u.password);
  await onboard(page);
  await admin().from("training_preferences").update({ limitations: ["knee"] }).eq("user_id", u.id);

  // Tabs einmal besuchen: Inhalte liegen danach im Browser-Cache (wie bei echter Nutzung)
  await page.goto("/today");
  const generated = await visible(page, "#today-next").textContent();
  await page.getByRole("link", { name: "Training" }).first().click();
  await expect(unitRow(page, generated!).getByText("Als Nächstes")).toBeVisible();

  // Langsame Verbindung (nur Chromium)
  if (info.project.name === "mobile") {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 300, downloadThroughput: 80_000, uploadThroughput: 40_000 });
  }

  // 1. Auffindbar: Training → Meine Pläne → Plan importieren (kein verstecktes Menü)
  await page.getByRole("link", { name: "Training" }).first().click();
  await page.getByRole("link", { name: /^Meine Pläne/ }).filter({ visible: true }).first().click();
  await page.getByRole("link", { name: "Plan importieren" }).filter({ visible: true }).click();
  await importText(page, BETA_PLAN, "Beta Beine");

  // 3. Studio: keine Equipment-Warnung; Knie-Einschränkung deutlich und je Übung nur einmal
  await expect(page.getByText(/benötigt .*nicht vorhanden|nicht verfügbares Equipment/)).toHaveCount(0);
  const health = page.getByLabel("Gesundheitliche Einschränkungen");
  await expect(health).toContainText("Beinstrecker belastet Knie");
  await expect(health).toContainText("Bulgarische Kniebeuge belastet Knie");
  await expect(health.getByText(/^Beinstrecker belastet Knie/)).toHaveCount(1);

  // 4. Eine eindeutige Aktion, mehrfaches Tippen legt nur einen Plan an
  const save = page.getByRole("button", { name: "Speichern und aktivieren" });
  await expect(save).toBeEnabled();
  await save.dblclick();
  await expect(page).toHaveURL(/\/training\?updated=imported/, { timeout: 30_000 });
  await expect(page.getByText(/Plan importiert und aktiviert/)).toBeVisible();
  const plans = await plansOf(u.id);
  expect(plans).toHaveLength(2);
  expect(plans.filter((p) => p.is_active)).toEqual([expect.objectContaining({ name: "Beta Beine", source: "imported" })]);

  // 2. Sofort der richtige Plan auf Training und Heute
  await expect(unitRow(page, "Beine A").getByText("Als Nächstes")).toBeVisible();
  await expect(visible(page, "#units")).toHaveText("Beta Beine");
  await page.getByRole("link", { name: "Heute" }).first().click();
  await expect(visible(page, "#today-next")).toHaveText("Beine A");
  await expect(page.getByRole("link", { name: "Einheit wechseln" })).toBeVisible();

  // 5. Flexible Einheit wählen und starten
  await page.getByRole("link", { name: "Einheit wechseln" }).click();
  await expect(page).toHaveURL(/\/training#units$/);
  const beineB = await openDay(page, "Beine B");
  await beineB.getByRole("button", { name: "Training starten" }).click();
  await expect(page).toHaveURL(/\/workout/);
  await expect(page.getByText("Beinbeuger sitzend").first()).toBeVisible();

  // Laufende Einheit fortsetzen (Heute), auch nach Neuladen
  await page.goto("/today");
  await expect(page.getByRole("link", { name: "Training fortsetzen" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Training fortsetzen" })).toBeVisible();
  await expect(visible(page, "#today-next")).toHaveText("Beine B");

  // Erneutes Anmelden: Plan bleibt aktiv
  await page.context().clearCookies();
  await login(page, u.email, u.password);
  await page.goto("/training");
  await expect(visible(page, "#units")).toHaveText("Beta Beine");
});

test("Nur speichern: aktiver Plan bleibt, später auf der Planseite aktivieren und jede Einheit dort starten @mobile", async ({ page }) => {
  test.setTimeout(120_000);
  const u = await createConfirmedUser("imp-keep");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training/plans");
  // Planverwaltung: Import gleichrangig oben
  await page.getByRole("link", { name: "Plan importieren" }).click();
  await importText(page, BETA_PLAN, "Gespeichert");
  await page.getByRole("button", { name: "Nur speichern" }).click();
  await expect(page.getByText(/Plan importiert und gespeichert. Er ist noch nicht aktiv/)).toBeVisible({ timeout: 15000 });
  expect((await plansOf(u.id)).map((p) => [p.source, p.is_active])).toEqual([
    ["generated", true],
    ["imported", false],
  ]);
  await expect(page.getByRole("button", { name: /starten$/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Diesen Plan aktivieren" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Plan aktivieren" }).click();
  await expect(page).toHaveURL(/\/training\?updated=activated/);
  await expect(unitRow(page, "Beine A").getByText("Als Nächstes")).toBeVisible();
  expect((await plansOf(u.id)).filter((p) => p.is_active).map((p) => p.name)).toEqual(["Gespeichert"]);

  // Aktiver Plan: jede Einheit direkt auf der Planseite startbar
  await page.getByRole("link", { name: /^Meine Pläne/ }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/training\/plans$/);
  await page.getByRole("link").filter({ hasText: "Gespeichert" }).filter({ visible: true }).first().click();
  await expect(page.getByText("Aktiver Plan", { exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "Beine B starten" }).click();
  await expect(page).toHaveURL(/\/workout/);
});

test("Homegym ohne Maschinen: echte Ausstattungs-Warnung mit Gerät, Speichern nicht blockiert @mobile", async ({ page }) => {
  test.setTimeout(90_000);
  const u = await createConfirmedUser("imp-home");
  await login(page, u.email, u.password);
  await onboard(page);
  await admin().from("training_preferences").update({ location: "home", equipment: ["dumbbell", "bench"] }).eq("user_id", u.id);
  await page.goto("/training/import");
  await importText(page, BETA_PLAN, "Zuhause");
  const eq = page.getByLabel("Ausstattung");
  await expect(eq).toContainText("Beinstrecker benötigt Maschinen (laut deinen Angaben zur Ausstattung nicht vorhanden).");
  await expect(eq).not.toContainText("Bulgarische Kniebeuge");
  await expect(page.getByText(/Welche Geräte dein Studio genau hat/)).toHaveCount(0);
  await page.getByRole("button", { name: "Speichern und aktivieren" }).click();
  await expect(page).toHaveURL(/\/training\?updated=imported/, { timeout: 15000 });
});

test("Neues Konto: Import vor dem Onboarding bleibt danach aktiv (kein generierter Plan) @mobile", async ({ page }) => {
  test.setTimeout(120_000);
  const u = await createConfirmedUser("imp-new");
  await login(page, u.email, u.password);
  await page.goto("/training/import");
  await importText(page, BETA_PLAN, "Erster Plan");
  await expect(page.getByRole("button", { name: "Nur speichern" })).toHaveCount(0);
  await page.getByRole("button", { name: "Speichern und aktivieren" }).click();
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 });

  await page.getByRole("radio", { name: /Muskelaufbau/ }).click();
  await next(page);
  await page.getByLabel("Wie sollen wir dich nennen?").fill("Neu");
  await page.getByLabel("Geburtsjahr").fill("1990");
  await page.getByLabel("Größe (cm)").fill("180");
  await page.getByLabel("Gewicht (kg)").fill("80");
  await next(page);
  await page.getByRole("radio", { name: /Überwiegend sitzend/ }).click();
  await next(page);
  await page.getByRole("radio", { name: /Einsteiger/ }).click();
  await next(page);
  await next(page);
  await next(page);
  await page.getByRole("checkbox").check();
  await expect(page.getByRole("button", { name: "Plan erstellen" })).toHaveCount(0);
  await page.getByRole("button", { name: "Mit „Erster Plan“ starten" }).click();
  await expect(page).toHaveURL(/\/today/, { timeout: 15000 });
  await expect(visible(page, "#today-next")).toHaveText("Beine A");
  expect((await plansOf(u.id)).map((p) => [p.name, p.is_active])).toEqual([["Erster Plan", true]]);
});
