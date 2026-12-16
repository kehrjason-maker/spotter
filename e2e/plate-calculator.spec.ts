import { expect, test } from "@playwright/test";
import { createConfirmedUser, login, onboard } from "./helpers";

test("Scheibenrechner: Langhantelübung zeigt Scheiben pro Seite, nächste machbare Gewichte und übernimmt das Gewicht @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("plates");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/training");
  await page.getByRole("button", { name: "Freies Training starten" }).click();
  await expect(page).toHaveURL(/\/workout$/);
  await page.getByRole("button", { name: "Übung hinzufügen" }).click();
  const picker = page.getByRole("dialog");
  await picker.getByLabel("Übung suchen").fill("Kniebeugen Langhantel");
  await picker.getByRole("button", { name: /^Kniebeugen \(Langhantel\)/ }).first().click();
  const name = "Kniebeugen (Langhantel)";
  await expect(page.getByRole("heading", { name })).toBeVisible();

  await page.getByRole("button", { name: `Scheibenrechner für ${name}` }).click();
  const sheet = page.getByRole("dialog", { name: "Scheibenrechner" });
  await expect(sheet).toBeVisible();
  const weight = sheet.getByLabel("Zielgewicht in kg");
  await weight.fill("100");
  await expect(sheet.getByRole("list", { name: "Scheiben pro Seite" }).getByRole("listitem")).toHaveText(["25", "15"]);
  await expect(sheet.getByText("20 kg Stange + 2 × 40 kg = 100 kg")).toBeVisible();

  // Nicht genau ladbar → nächste Möglichkeiten antippen
  await weight.fill("61");
  await expect(sheet.getByText("61 kg geht mit deinen Scheiben nicht genau.")).toBeVisible();
  await sheet.getByRole("button", { name: "62,5 kg" }).click();
  await expect(weight).toHaveValue("62,5");
  await expect(sheet.getByRole("list", { name: "Scheiben pro Seite" }).getByRole("listitem")).toHaveText(["20", "1,25"]);

  // Ohne 1,25er geht 62,5 nicht mehr genau (Einstellung bleibt auf dem Gerät)
  await sheet.getByRole("group", { name: "Vorhandene Scheiben" }).getByRole("checkbox", { name: "1,25" }).click();
  await expect(sheet.getByText("62,5 kg geht mit deinen Scheiben nicht genau.")).toBeVisible();
  await sheet.getByRole("group", { name: "Vorhandene Scheiben" }).getByRole("checkbox", { name: "1,25" }).click();

  // Stangengewicht ändern
  await sheet.getByRole("radiogroup", { name: "Stangengewicht" }).getByRole("radio", { name: "15 kg" }).click();
  await expect(sheet.getByText("15 kg Stange + 2 × 23,75 kg = 62,5 kg")).toBeVisible();
  await sheet.getByRole("radiogroup", { name: "Stangengewicht" }).getByRole("radio", { name: "20 kg" }).click();

  // Übernehmen schreibt das Gewicht in den ersten offenen Satz
  await sheet.getByRole("button", { name: "62,5 kg für Satz 1 übernehmen" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByLabel(`${name}, Satz 1: Gewicht in kg`, { exact: true })).toHaveValue("62,5");
  // Nach Reload sind die Einstellungen noch da
  await page.reload();
  await page.getByRole("button", { name: `Scheibenrechner für ${name}` }).click();
  await expect(page.getByRole("dialog", { name: "Scheibenrechner" }).getByLabel("Zielgewicht in kg")).toHaveValue("62,5");
});
