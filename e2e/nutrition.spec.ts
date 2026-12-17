import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { addManual, saveSelection } from "./nutrition-helpers";

test("Ernährungstagebuch: suchen, eintragen, bearbeiten, offline, kopieren @mobile @desktop", async ({ page, context }) => {
  const u = await createConfirmedUser("diary");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  await expect(page.getByText(/^Heute, /)).toBeVisible();
  const live = async () => (await admin().from("food_logs").select("id").eq("user_id", u.id).is("deleted_at", null)).data?.length;

  // Online-Suche (Open Food Facts) nur auf Knopfdruck; Detail mit Portion des Produkts
  await page.getByRole("link", { name: "Zu Frühstück hinzufügen" }).click();
  const search = page.getByLabel("Lebensmittel suchen");
  await search.fill("Ehrmann Pudding");
  await page.getByRole("button", { name: "Weitere Produkte online suchen" }).click();
  await page.getByRole("button", { name: /^High Protein Pudding Schoko, Ehrmann: Details$/ }).first().click();
  const detail = page.getByRole("dialog", { name: "High Protein Pudding Schoko" });
  await expect(detail.getByLabel("Einheit")).toHaveValue("0");
  await expect(detail.getByText("Entspricht 200 g.")).toBeVisible();
  await detail.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await saveSelection(page);
  await expect(page.getByTestId("meal-breakfast")).toContainText("High Protein Pudding Schoko (Ehrmann)");
  await expect(page.getByTestId("kcal-eaten")).toHaveText(/^150\s*kcal/);

  // Zweites Mal: Suche in der eigenen Datenbank beim Tippen, fehlertolerant; Menge im Detail auf 100 g
  await page.getByRole("link", { name: "Zu Snacks hinzufügen" }).click();
  await search.fill("pudding schoko");
  await page.getByRole("button", { name: /^High Protein Pudding Schoko, Ehrmann: Details$/ }).first().click();
  await detail.getByLabel("Einheit").selectOption("-1");
  await detail.getByLabel("Menge", { exact: true }).fill("100");
  await detail.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await saveSelection(page);
  await expect(page.getByTestId("meal-snack")).toContainText("75");

  // Bearbeiten: Menge ändern und in Abendessen verschieben (derselbe Eintrag)
  await page.getByRole("link", { name: "Snacks öffnen" }).click();
  await page.getByRole("button", { name: /High Protein Pudding Schoko \(Ehrmann\) bearbeiten/ }).click();
  const entry = page.getByRole("dialog", { name: "High Protein Pudding Schoko (Ehrmann)" });
  await entry.getByLabel("Menge", { exact: true }).fill("150");
  await entry.getByLabel("Mahlzeit").selectOption({ label: "Abendessen" });
  await entry.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page.getByText("Snacks ist noch leer")).toBeVisible();
  await page.getByRole("button", { name: "Zurück" }).click();
  await expect(page.getByTestId("meal-dinner")).toContainText("113");
  await expect.poll(live, { timeout: 15000 }).toBe(2);

  // Manueller Eintrag ohne Protein: zählt als fehlend, nicht als 0
  await addManual(page, "Mittagessen", { name: "Pasta im Restaurant", kcal: "800" });
  await expect(page.getByText("1 ohne Angabe").first()).toBeVisible();
  // Erst nach abgeschlossener Übertragung die Verbindung trennen (laufende Anfrage nicht abreißen)
  await expect.poll(live, { timeout: 15000 }).toBe(3);
  // Nach dem Speichern lädt die Übersicht die Erfassung neu vor (Seiten-Cache wurde geleert).
  // Bricht das Netz in diesen ersten Sekunden weg, wartet das Öffnen auf die Verbindung (KNOWN_ISSUES).
  await page.waitForTimeout(3000);

  // Offline erfassen
  await context.setOffline(true);
  await addManual(page, "Snacks", { name: "Apfel", kcal: "80" });
  await expect(page.getByText("Offline – auf dem Gerät gesichert")).toBeVisible();
  await context.setOffline(false);
  await expect.poll(live, { timeout: 15000 }).toBe(4);

  // Löschen
  await page.getByRole("link", { name: "Abendessen öffnen" }).click();
  await page.getByRole("button", { name: /bearbeiten$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Löschen" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Löschen" }).click();
  await expect(page.getByText("Abendessen ist noch leer")).toBeVisible();
  await expect.poll(live, { timeout: 15000 }).toBe(3);

  const { data: cached } = await admin().from("foods").select("name, source, license").eq("barcode", "4006381333931");
  expect(cached?.[0]).toMatchObject({ source: "open_food_facts", license: "ODbL 1.0 (Open Food Facts)" });

  // Nächster Tag: Frühstück wie gestern
  await page.goto("/nutrition");
  await page.getByRole("link", { name: "Nächster Tag" }).click();
  await expect(page.getByText(/^Morgen, /)).toBeVisible();
  await page.getByRole("link", { name: "Frühstück öffnen" }).click();
  await page.getByRole("button", { name: /^Wie gestern \(1 · 150 kcal\)/ }).click();
  await expect(page.getByRole("button", { name: /High Protein Pudding/ })).toBeVisible();
  await expect.poll(live, { timeout: 15000 }).toBe(4);
});
