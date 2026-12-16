import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { openDay, unitRow } from "./workout-helpers";

async function doOneSetAndAbort(page: Page) {
  const card = page.locator("main section").first();
  const name = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");
  await card.getByLabel(`${name}, Satz 1: Gewicht in kg`, { exact: true }).fill("40");
  await card.getByLabel(`${name}, Satz 1: Wiederholungen`, { exact: true }).fill("10");
  await card.getByRole("button", { name: `${name}, Satz 1 erledigt` }).click();
  await page.getByRole("button", { name: "Überspringen" }).click();
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Als abgebrochen speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}/, { timeout: 15000 });
}

test("Übersicht: Wochenkalender, Tagesansicht mit Muskelkarte, Zurück-Geste und Start @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("overview");
  await login(page, u.email, u.password);
  await onboard(page);
  const { data: days } = await admin().from("training_days").select("id, name, weekday").eq("user_id", u.id).order("position");

  await page.goto("/training");
  const calendar = page.getByRole("region", { name: "Trainingskalender" }).filter({ visible: true });
  await expect(calendar.getByText("Diese Woche")).toBeVisible();
  await expect(calendar.getByRole("button", { name: /, \d+\. Dezember/ })).toHaveCount(7);
  await expect(calendar.locator("[aria-current=date]")).toHaveCount(1);
  // Blättern: nächste Woche zeigt die festen Trainingstage als geplant, „Heute“ springt zurück
  await calendar.getByRole("button", { name: "Nächste Woche" }).click();
  await expect(calendar.getByText(/^KW \d+/)).toBeVisible();
  await expect(calendar.getByRole("button", { name: /Training geplant$/ })).toHaveCount(days!.filter((d) => d.weekday !== null).length);
  await calendar.getByRole("button", { name: "Heute", exact: true }).click();
  await expect(calendar.getByText("Diese Woche")).toBeVisible();

  // Karten: ganze Karte tippbar, genau eine nächste Einheit markiert, kein eigener Start-Knopf auf der Karte
  const nextCard = page.locator("#units-list > li").filter({ visible: true }).filter({ has: page.getByText("Als Nächstes", { exact: true }) });
  await expect(nextCard).toHaveCount(1);
  const nextId = await nextCard.getAttribute("id");
  const next = days!.find((d) => d.id === nextId)!;
  await expect(unitRow(page, next.name).getByText("Als Nächstes")).toBeVisible();
  await expect(page.locator("#units-list").filter({ visible: true }).getByRole("button", { name: /starten$/ })).toHaveCount(0);

  // Tagesansicht: Kennzahlen, Muskelkarte, Übungsliste; URL trägt den Tag (Zurück-Geste schließt)
  const view = await openDay(page, next.name);
  await expect(page).toHaveURL(new RegExp(`/training\\?tag=${next.id}$`));
  await expect(view.getByRole("heading", { name: next.name })).toBeVisible();
  await expect(view.getByText("Arbeitssätze")).toBeVisible();
  await expect(view.getByRole("img", { name: /^Beanspruchte Muskeln\. Hauptsächlich: / })).toBeVisible();
  await expect(view.getByRole("button", { name: "Training starten" })).toBeVisible();
  await page.goBack();
  await expect(view).toHaveCount(0);
  await expect(page).toHaveURL(/\/training$/);

  // Direkter Link öffnet die Tagesansicht, Escape schließt sie
  await page.goto(`/training?tag=${next.id}`);
  const direct = page.locator('[role="dialog"][aria-modal="true"]');
  await expect(direct.getByRole("heading", { name: next.name })).toBeVisible();
  // Nach dem Laden liegt der Fokus auf „Zurück“ (Tastatur und Screenreader starten in der Ansicht)
  await expect(direct.getByRole("button", { name: "Zurück zur Übersicht" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(direct).toHaveCount(0);

  // Starten aus der Tagesansicht, nach Abbruch steht der Tag im Kalender und an der Karte
  const again = await openDay(page, next.name);
  await again.getByRole("button", { name: "Training starten" }).click();
  await expect(page).toHaveURL(/\/workout$/);
  await doOneSetAndAbort(page);
  await page.goto("/training");
  await expect(unitRow(page, next.name).getByText("Abgebrochen", { exact: true })).toBeVisible();
  const today = calendar.locator("[aria-current=date]");
  await today.click();
  await expect(calendar.getByText(next.name).first()).toBeVisible();
  await expect(calendar.getByText("Abgebrochen", { exact: true })).toBeVisible();
});

test("Neuer Plan: Auswahl, eigenen Plan nur speichern und wieder löschen @mobile", async ({ page }) => {
  const u = await createConfirmedUser("plan-delete");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training/new");
  await expect(page.getByRole("link", { name: /Plan aus deinen Angaben generieren/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Plan importieren/ })).toBeVisible();
  await page.getByRole("link", { name: /Leeren Plan selbst erstellen/ }).click();
  await expect(page).toHaveURL(/\/training\/builder$/);
  await page.getByLabel("Name des Plans").fill("Zum Löschen");
  await page.getByRole("button", { name: "Übung zu Tag 1 hinzufügen" }).click();
  await page.getByRole("dialog").getByLabel("Übung suchen").fill("Bankdrücken Langhantel");
  await page.getByRole("dialog").getByRole("button", { name: /^Bankdrücken \(Langhantel\)/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "1 Übung hinzufügen" }).click();
  // Doppeltes Tippen legt keinen zweiten Plan an
  await page.getByRole("button", { name: "Nur speichern" }).dblclick();
  await expect(page).toHaveURL(/\/training\/plans\/[0-9a-f-]{36}\?saved=1$/, { timeout: 15000 });
  const db = admin();
  const { data: plans } = await db.from("training_plans").select("id, name, is_active").eq("user_id", u.id);
  expect(plans!.map((p) => [p.name, p.is_active]).sort()).toEqual([
    ["Zum Löschen", false],
    [expect.any(String), true],
  ].sort());

  await page.goto("/training/plans");
  await page.getByRole("button", { name: "Weitere Aktionen für Zum Löschen" }).click();
  await page.getByRole("menuitem", { name: "Löschen" }).click();
  await page.getByRole("dialog", { name: "Plan löschen?" }).getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.getByText("Zum Löschen")).toHaveCount(0);
  const { data: left } = await db.from("training_plans").select("name, is_active").eq("user_id", u.id);
  expect(left).toHaveLength(1);
  expect(left![0].is_active).toBe(true);
  // Der aktive Plan bietet kein Löschen an
  await page.getByRole("button", { name: /^Weitere Aktionen für/ }).first().click();
  await expect(page.getByRole("menuitem", { name: "Löschen" })).toHaveCount(0);
});
