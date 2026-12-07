import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

test("Ernährungstagebuch: suchen, eintragen, bearbeiten, offline, kopieren @mobile @desktop", async ({ page, context }) => {
  const u = await createConfirmedUser("diary");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  await expect(page.getByText(/^Heute, /)).toBeVisible();

  // Online-Suche (Open Food Facts) nur auf Knopfdruck
  await page.getByRole("button", { name: "Zu Frühstück hinzufügen" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Lebensmittel suchen").fill("Ehrmann Pudding");
  await sheet.getByRole("button", { name: /in Open Food Facts suchen/ }).click();
  await sheet.getByRole("button", { name: /High Protein Pudding Schoko/ }).first().click();
  await expect(sheet.getByLabel("Einheit")).toHaveValue("0");
  await expect(sheet.getByText("Entspricht 200 g.")).toBeVisible();
  await sheet.getByRole("button", { name: "Hinzufügen" }).click();
  await sheet.getByRole("button", { name: "Fertig" }).click();
  const breakfast = page.getByRole("region", { name: "Frühstück" });
  await expect(breakfast.getByRole("button", { name: /High Protein Pudding Schoko \(Ehrmann\) bearbeiten/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tagessumme" }).getByText("150", { exact: true })).toBeVisible();

  // Zweites Mal: lokale Suche beim Tippen, fehlertolerant
  await page.getByRole("button", { name: "Zu Snacks hinzufügen" }).click();
  await sheet.getByLabel("Lebensmittel suchen").fill("pudding schoko");
  await sheet.getByRole("button", { name: /High Protein Pudding Schoko/ }).first().click();
  await sheet.getByLabel("Einheit").selectOption("-1");
  await sheet.getByLabel("Menge").fill("100");
  await sheet.getByRole("button", { name: "Hinzufügen" }).click();
  await sheet.getByRole("button", { name: "Fertig" }).click();
  const snacks = page.getByRole("region", { name: "Snacks" });
  await expect(snacks.getByText("75", { exact: true })).toBeVisible();

  // Bearbeiten: Menge ändern und in Abendessen verschieben
  await snacks.getByRole("button", { name: /bearbeiten/ }).click();
  await sheet.getByLabel("Menge (g bzw. ml)").fill("150");
  await sheet.getByLabel("Mahlzeit").selectOption("dinner");
  await sheet.getByRole("button", { name: "Speichern" }).click();
  const dinner = page.getByRole("region", { name: "Abendessen" });
  await expect(dinner.getByText("113", { exact: true })).toBeVisible();

  // Manueller Eintrag ohne Protein: zählt als fehlend
  await page.getByRole("button", { name: "Zu Mittagessen hinzufügen" }).click();
  await sheet.getByRole("radio", { name: "Manuell" }).click();
  await sheet.getByLabel("Bezeichnung").fill("Pasta im Restaurant");
  await sheet.getByLabel("Kalorien (kcal)").fill("800");
  await sheet.getByRole("button", { name: "Eintragen" }).click();
  await expect(page.getByText("1 ohne Angabe").first()).toBeVisible();

  // Offline erfassen
  await context.setOffline(true);
  await page.getByRole("button", { name: "Zu Snacks hinzufügen" }).click();
  await sheet.getByRole("radio", { name: "Manuell" }).click();
  await sheet.getByLabel("Bezeichnung").fill("Apfel");
  await sheet.getByLabel("Kalorien (kcal)").fill("80");
  await sheet.getByRole("button", { name: "Eintragen" }).click();
  await expect(page.getByText("Offline – auf dem Gerät gesichert")).toBeVisible();
  await context.setOffline(false);
  await expect
    .poll(async () => (await admin().from("food_logs").select("name_snapshot").eq("user_id", u.id).is("deleted_at", null)).data?.length, { timeout: 15000 })
    .toBe(4);

  // Löschen
  await dinner.getByRole("button", { name: /bearbeiten/ }).click();
  await sheet.getByRole("button", { name: "Löschen" }).click();
  await expect(dinner.getByRole("button", { name: /bearbeiten/ })).toHaveCount(0);
  await expect.poll(async () => (await admin().from("food_logs").select("id").eq("user_id", u.id).is("deleted_at", null)).data?.length, { timeout: 15000 }).toBe(3);

  const { data: cached } = await admin().from("foods").select("name, source, license").eq("barcode", "4006381333931");
  expect(cached?.[0]).toMatchObject({ source: "open_food_facts", license: "ODbL 1.0 (Open Food Facts)" });

  // Nächster Tag: Frühstück wie gestern
  await page.getByRole("link", { name: "Nächster Tag" }).click();
  await expect(page.getByText(/^Morgen, /)).toBeVisible();
  await page.getByRole("region", { name: "Frühstück" }).getByRole("button", { name: "Wie gestern: 1 Eintrag übernehmen" }).click();
  await expect(page.getByRole("region", { name: "Frühstück" }).getByRole("button", { name: /High Protein Pudding/ })).toBeVisible();
});
