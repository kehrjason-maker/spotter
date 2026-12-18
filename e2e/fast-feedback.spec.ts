import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { openUnit } from "./workout-helpers";

// Sofortige Rückmeldung: Gewicht erscheint vor der Serverantwort, Löschen ist ohne Neuladen sichtbar und umkehrbar.
test("Gewicht: sofort angezeigt, Löschen mit Rückgängig, Training kompakt @mobile @desktop", async ({ page }) => {
  test.setTimeout(60_000);
  const u = await createConfirmedUser("fast");
  await login(page, u.email, u.password);
  await onboard(page);

  // Serveraktion künstlich verzögern (langsames Netz): Die Anzeige darf darauf nicht warten.
  await page.goto("/progress?ansicht=gewicht");
  await page.route("**/progress*", async (route) => {
    if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  const weight = page.locator("#weight").filter({ visible: true });
  await expect(weight.getByText("78,0", { exact: false }).first()).toBeVisible();
  await weight.getByRole("button", { name: "Gewicht eintragen" }).click();
  await weight.getByLabel("Gewicht in kg").fill("80,4");
  await weight.getByRole("button", { name: "Speichern" }).click();
  await expect(weight.getByText("80,4", { exact: false }).first()).toBeVisible({ timeout: 700 });
  await expect(weight.getByText("Wird gespeichert …")).toBeVisible();
  await expect(weight.getByText("Gespeichert.")).toBeVisible({ timeout: 10_000 });
  await page.unroute("**/progress*");
  const db = admin();
  const { data } = await db.from("weight_logs").select("weight_kg").eq("user_id", u.id);
  expect(data?.map((r) => Number(r.weight_kg))).toContain(80.4);

  // Löschen ohne Rückfrage, Eintrag verschwindet sofort, Rückgängig stellt ihn wieder her.
  await page.goto("/progress?ansicht=gewicht");
  const del = page.getByRole("button", { name: /^Eintrag vom .* löschen$/ }).first();
  const label = (await del.getAttribute("aria-label"))!;
  await del.click();
  await expect(page.getByRole("button", { name: label })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "gelöscht" })).toBeVisible();
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(page.getByRole("button", { name: label })).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await expect(page.getByRole("button", { name: label })).toBeVisible();

  // Trainingsseite: Einheiten kompakt als Karten, die Übungen stehen in der Tagesansicht.
  await page.goto("/training");
  const cards = page.locator("#units-list > li > a").filter({ visible: true });
  await expect(cards.first()).toBeVisible();
  await expect(page.locator("#units-list").filter({ visible: true }).getByRole("heading", { name: "Übungen" })).toHaveCount(0);
  const view = await openUnit(page, 0);
  await expect(view.getByRole("heading", { name: "Übungen" })).toBeVisible();
  expect(await view.locator("ol li").count()).toBeGreaterThan(2);
});
