import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { saveSelection } from "./nutrition-helpers";

/**
 * Foto-Erfassung mit dem Test-Anbieter (Server mit MEAL_SCAN_PROVIDER=mock starten, siehe README).
 * Der Mock liefert immer dieselbe Beispielmahlzeit: Es wird der Ablauf geprüft, nicht die Bilderkennung.
 */

/** Kleines, gültiges PNG (einfarbig) als „Foto“. */
function testPng(size = 96): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // Bittiefe
  ihdr[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, 0)]);
  for (let x = 0; x < size; x++) row.set([200, 160 - x, 60 + x], 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

async function choosePhoto(page: Page) {
  await page.getByTestId("meal-photo-gallery").setInputFiles({ name: "teller.png", mimeType: "image/png", buffer: testPng() });
  await expect(page.getByRole("img", { name: "Foto der Mahlzeit" })).toBeVisible();
}

async function newCode(maxRedemptions = 5) {
  const code = `E2E-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const { error } = await admin().from("feature_codes").insert({ code, feature: "meal_scan", max_redemptions: maxRedemptions });
  if (error) throw error;
  return code;
}

const kcal = async (page: Page) => Number((await page.getByTestId("scan-kcal").innerText()).replace(/\./g, ""));

test("Essen fotografieren: Einwilligung, Analyse, Rückfrage, Korrekturen, Eintragen mit Rückgängig @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("meal-scan");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  // Closed Beta: ohne Freischaltcode keine KI-Knöpfe (Feature Flag aiFoodLockedEntry); Direktlink zeigt die Freischaltung
  await expect(page.getByRole("button", { name: "Essen fotografieren" })).toHaveCount(0);
  await page.goto("/nutrition/add?slot=breakfast&method=photo");
  const scanner = page.getByRole("dialog", { name: "Essen fotografieren" });
  // Ohne Freischaltcode gesperrt; falscher Code wird abgelehnt
  await expect(scanner.getByText("Foto-Erfassung freischalten")).toBeVisible();
  await scanner.getByLabel("Freischaltcode").fill("FALSCH-123");
  await scanner.getByRole("button", { name: "Freischalten" }).click();
  await expect(scanner.getByText("Dieser Code ist ungültig oder abgelaufen.")).toBeVisible();
  await scanner.getByLabel("Freischaltcode").fill((await newCode()).toLowerCase());
  await scanner.getByRole("button", { name: "Freischalten" }).click();
  await expect(scanner.getByText("Bevor du das erste Foto analysierst")).toBeVisible();
  await scanner.getByRole("button", { name: "Zustimmen und fortfahren" }).click();
  await expect(scanner.getByRole("button", { name: "Foto aufnehmen" })).toBeVisible();
  const consents = await admin().from("consents").select("consent_type, granted").eq("user_id", u.id).like("consent_type", "ai_meal_scan%");
  expect(consents.data).toHaveLength(2);

  await choosePhoto(page);
  await scanner.getByRole("button", { name: "Analysieren" }).click();
  await expect(scanner.getByRole("heading", { name: "Ergebnis prüfen" })).toBeVisible({ timeout: 20000 });

  // Bestandteile einzeln, Bereich statt Scheingenauigkeit, unbekanntes Teil ehrlich ohne Werte
  const items = scanner.getByRole("region", { name: "Erkannte Lebensmittel" });
  await expect(items.getByText("Reis, weiß, gekocht")).toBeVisible();
  await expect(items.getByText("Brokkoli, gekocht")).toBeVisible();
  await expect(items.getByText("Dönersoße", { exact: true })).toBeVisible();
  await expect(scanner.getByTestId("scan-range")).toContainText("Plausibler Bereich");
  await expect(scanner.getByText("1 Bestandteil ohne Nährwerte ist nicht enthalten.")).toBeVisible();
  const before = await kcal(page);
  expect(before).toBeGreaterThan(500);

  // Rückfrage zu verstecktem Fett
  await scanner.getByRole("button", { name: "Ja, etwa 1 EL" }).click();
  await expect(items.getByText("Rapsöl", { exact: true })).toBeVisible();
  const withOil = await kcal(page);
  expect(withOil - before).toBeGreaterThan(80);

  // Korrektur, lokal verstanden
  await scanner.getByRole("textbox", { name: "Korrektur in eigenen Worten" }).fill("250 g Reis");
  await scanner.getByRole("button", { name: "Korrektur anwenden" }).click();
  await expect(scanner.getByText(/Übernommen/)).toBeVisible();
  expect(await kcal(page)).toBe(withOil + 65);

  // Korrektur, die nur die KI versteht (Mock): Sahne hinzufügen
  await scanner.getByRole("textbox", { name: "Korrektur in eigenen Worten" }).fill("da war noch ein Schuss sahne drin");
  await scanner.getByRole("button", { name: "Korrektur anwenden" }).click();
  await expect(items.getByText("Schlagsahne", { exact: true })).toBeVisible();

  // Speichern erst möglich, wenn das unbekannte Teil geklärt ist
  await expect(scanner.getByRole("button", { name: "Zur Auswahl hinzufügen" })).toBeDisabled();
  await items.getByRole("button", { name: "Dönersoße bearbeiten" }).click();
  await items.getByRole("button", { name: "Entfernen" }).click();
  await expect(items.getByText("Dönersoße", { exact: true })).toHaveCount(0);

  // Rückgängig in der Ergebnisansicht
  await scanner.getByRole("button", { name: "Rückgängig" }).click();
  await expect(items.getByText("Dönersoße", { exact: true })).toBeVisible();
  // noch aufgeklappt
  await items.getByRole("button", { name: "Entfernen" }).click();

  // Ernährung 2.0: Ergebnis kommt in die Auswahl, erst „Speichern“ schreibt ins Tagebuch.
  await scanner.getByRole("button", { name: "Zur Auswahl hinzufügen" }).click();
  await expect(scanner).toBeHidden();
  await expect(page.getByTestId("selection-count")).toHaveText("5");
  expect((await admin().from("food_logs").select("id").eq("user_id", u.id)).data).toHaveLength(0);
  await saveSelection(page);
  await expect.poll(async () => (await admin().from("food_logs").select("id").eq("user_id", u.id).is("deleted_at", null)).data?.length, { timeout: 15000 }).toBe(5);
  await expect.poll(async () => (await admin().from("meal_scans").select("status").eq("user_id", u.id).eq("kind", "photo")).data?.map((r) => r.status), { timeout: 10000 }).toEqual(["saved"]);

  // Alle Einträge der Mahlzeit gemeinsam löschen
  await page.getByRole("link", { name: "Frühstück öffnen" }).click();
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await page.getByRole("button", { name: "Alle auswählen" }).click();
  await page.getByRole("button", { name: "Löschen", exact: true }).click();
  await page.getByRole("dialog", { name: "5 Lebensmittel löschen?" }).getByRole("button", { name: "Löschen" }).click();
  await expect(page.getByText("Frühstück ist noch leer")).toBeVisible();
  await expect.poll(async () => (await admin().from("food_logs").select("id").eq("user_id", u.id).is("deleted_at", null)).data?.length, { timeout: 15000 }).toBe(0);
});

test("Essen fotografieren: Abbrechen, manuell weiter, Einwilligung widerrufen @mobile", async ({ page }) => {
  const u = await createConfirmedUser("meal-scan-cancel");
  await login(page, u.email, u.password);
  await onboard(page);

  // Freischalten über das Gutscheinfeld im Profil
  await page.goto("/profile");
  await page.getByText("Freischaltcode einlösen").click();
  await page.getByLabel("Gutscheincode").fill(await newCode());
  await page.getByRole("button", { name: "Einlösen" }).click();
  await expect(page.getByText(/KI-Erfassung freigeschaltet/)).toBeVisible();

  // Startseite zeigt keinen Foto-Knopf mehr (Feature Flag mealScanOnToday); Direktlink funktioniert weiter
  await page.goto("/training");
  await expect(page.getByRole("link", { name: "Foto" })).toHaveCount(0);
  await page.goto("/nutrition/add?slot=breakfast&method=photo");
  const scanner = page.getByRole("dialog", { name: "Essen fotografieren" });
  await scanner.getByRole("button", { name: "Zustimmen und fortfahren" }).click();
  await choosePhoto(page);
  await scanner.getByRole("button", { name: "Analysieren" }).click();
  await expect(scanner.getByText("Erkenne Lebensmittel …")).toBeVisible();
  await scanner.getByRole("button", { name: "Abbrechen" }).click();
  await expect(scanner.getByRole("button", { name: "Analysieren" })).toBeVisible();

  // Manuelle Alternative öffnet direkt die manuelle Eingabe
  await scanner.getByRole("button", { name: "Schließen" }).click();
  await expect(scanner).toBeHidden();
  await page.getByRole("tab", { name: "Foto" }).click();
  await scanner.getByRole("button", { name: "Lieber manuell eintragen" }).click();
  await expect(page.getByRole("dialog", { name: "Manuell eintragen" }).getByLabel("Bezeichnung")).toBeVisible();

  // Widerruf im Profil: danach fragt der Scanner wieder nach der Einwilligung
  await page.goto("/profile");
  const box = page.getByLabel("Fotos und Beschreibungen zur Analyse an den KI-Anbieter senden");
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(box).not.toBeChecked();
  await page.getByRole("button", { name: "Scan-Verlauf löschen" }).click();
  await expect(page.getByText(/aus dem Verlauf gelöscht|Kein Scan-Verlauf vorhanden/)).toBeVisible();
  await expect.poll(async () => (await admin().from("meal_scans").select("id").eq("user_id", u.id)).data?.length, { timeout: 10000 }).toBe(0);
  await page.goto("/nutrition/add?slot=breakfast");
  await page.getByRole("tab", { name: "Foto" }).click();
  await expect(scanner.getByText("Bevor du das erste Foto analysierst")).toBeVisible();
});
