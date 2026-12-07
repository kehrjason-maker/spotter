import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

test("Startseite: Essen eintragen, Scannen und letzten Eintrag wiederholen @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("home");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.getByRole("link", { name: "Eintragen", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByLabel("Lebensmittel suchen")).toBeVisible();
  await sheet.getByRole("radio", { name: "Manuell" }).click();
  await sheet.getByLabel("Bezeichnung").fill("Skyr mit Beeren");
  await sheet.getByLabel("Kalorien (kcal)").fill("220");
  await sheet.getByLabel("Protein (g)").fill("25");
  await sheet.getByRole("button", { name: "Eintragen" }).click();
  await expect.poll(async () => (await admin().from("food_logs").select("id").eq("user_id", u.id)).data?.length, { timeout: 15000 }).toBe(1);

  await page.goto("/today");
  await page.getByRole("link", { name: "Barcode" }).click();
  await expect(page.getByRole("dialog").getByLabel("Barcode eingeben")).toBeVisible();

  await page.goto("/today");
  await page.getByRole("button", { name: /Erneut eintragen/ }).click();
  await expect(page.getByText(/Skyr mit Beeren bei .* eingetragen/)).toBeVisible();
  await expect.poll(async () => (await admin().from("food_logs").select("id").eq("user_id", u.id)).data?.length, { timeout: 15000 }).toBe(2);
});
