import { expect, test } from "@playwright/test";
import { createConfirmedUser, login, next, onboard } from "./helpers";
import { startNextUnit } from "./workout-helpers";

/** Erster Start: kein leeres oder irreführendes „Heute“, Plan ist nicht erzwungen. */
test("Nach dem Onboarding mit Plan: erste Einheit sofort startbar, nie „Ruhetag“ @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("first-run");
  await login(page, u.email, u.password);
  await onboard(page);
  await expect(page.getByText("Heute ist Ruhetag")).toHaveCount(0);
  // Erste Einheit ist markiert und über ihre Karte direkt startbar
  await expect(page.locator("#units-list > li").filter({ visible: true }).filter({ has: page.getByText("Als Nächstes", { exact: true }) })).toHaveCount(1);
  await startNextUnit(page);
  await expect(page).toHaveURL(/\/workout/);
});

test("Onboarding ohne Plan: Heute bietet Plan erstellen, importieren, selbst bauen und freies Training @mobile", async ({ page }) => {
  const u = await createConfirmedUser("first-run-noplan");
  await login(page, u.email, u.password);
  await page.getByRole("radio", { name: /Kraftsteigerung/ }).click();
  await next(page);
  await page.getByLabel("Wie sollen wir dich nennen?").fill("Ohne Plan");
  await page.getByLabel("Geburtsjahr").fill("1990");
  await page.getByLabel("Größe (cm)").fill("180");
  await page.getByLabel("Gewicht (kg)").fill("85");
  await next(page);
  await page.getByRole("radio", { name: /Überwiegend sitzend/ }).click();
  await next(page);
  await page.getByRole("radio", { name: /Fortgeschritten/ }).click();
  await next(page);
  await next(page);
  await next(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /Ohne Plan starten/ }).click();
  await expect(page).toHaveURL(/\/training/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Wie möchtest du starten?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Plan erstellen lassen" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Plan importieren" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Eigenen Plan bauen" })).toBeVisible();
  await page.getByRole("button", { name: "Freies Training starten" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/workout/);
});
