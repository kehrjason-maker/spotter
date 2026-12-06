import { expect, test, type Browser, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

async function firstExercise(page: Page) {
  const card = page.locator("main section").first();
  const name = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");
  return { card, name };
}

async function completeSet(page: Page, n: number, weight: string, reps: string) {
  const { card, name } = await firstExercise(page);
  await card.getByLabel(`${name}, Satz ${n}: Gewicht in kg`, { exact: true }).fill(weight);
  await card.getByLabel(`${name}, Satz ${n}: Wiederholungen`, { exact: true }).fill(reps);
  await card.getByRole("button", { name: `${name}, Satz ${n} erledigt` }).click();
  return name;
}

async function waitSynced(page: Page) {
  await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible({ timeout: 15000 });
}

async function newDevice(browser: Browser, email: string, password: string) {
  const ctx = await browser.newContext({ locale: "de-DE", timezoneId: "Europe/Berlin" });
  const page = await ctx.newPage();
  await login(page, email, password);
  return { ctx, page };
}

test("Training auf einem anderen Gerät fortsetzen und Konflikt lösen @mobile @desktop", async ({ page, browser }) => {
  const u = await createConfirmedUser("resume");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training");
  await page.getByRole("button", { name: /starten$/ }).first().click();
  await expect(page).toHaveURL(/\/workout$/);
  const name = await completeSet(page, 1, "50", "10");
  await page.getByRole("button", { name: "Überspringen" }).click();
  await waitSynced(page);

  // Zweites Gerät: Training wird zum Fortsetzen angeboten
  const b = await newDevice(browser, u.email, u.password);
  await b.page.goto("/training");
  await expect(b.page.getByText(/ist noch nicht beendet/)).toBeVisible();
  await b.page.getByRole("button", { name: "Hier fortsetzen" }).click();
  await expect(b.page).toHaveURL(/\/workout$/);
  await expect(b.page.getByRole("button", { name: `${name}, Satz 1 als offen markieren` })).toBeVisible();
  await completeSet(b.page, 2, "50", "9");
  await waitSynced(b.page);

  // Erstes Gerät ändert den alten Stand → Konflikt wird erkannt statt still zu überschreiben
  const { card } = await firstExercise(page);
  await card.getByLabel(`${name}, Satz 3: Wiederholungen`, { exact: true }).fill("7");
  await expect(page.getByText("Dieses Training wurde auf einem anderen Gerät weitergeführt.")).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Stand vom anderen Gerät laden" }).click();
  await expect(page.getByText("Dieses Training wurde auf einem anderen Gerät weitergeführt.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: `${name}, Satz 2 als offen markieren` })).toBeVisible();

  const { data: sets } = await admin().from("workout_sets").select("reps, completed_at").eq("user_id", u.id).not("completed_at", "is", null);
  expect(sets).toHaveLength(2);
  await b.ctx.close();
});

test("Lokale Trainingsdaten bleiben beim Kontowechsel getrennt @mobile", async ({ page, context }) => {
  const a = await createConfirmedUser("owner-a");
  const b = await createConfirmedUser("owner-b");
  await login(page, a.email, a.password);
  await onboard(page);
  await page.goto("/training");
  await page.getByRole("button", { name: /starten$/ }).first().click();
  await expect(page).toHaveURL(/\/workout$/);
  // Offline erfasst: noch nicht übertragen
  await context.setOffline(true);
  await completeSet(page, 1, "40", "12");
  await expect(page.getByText(/Offline – auf dem Gerät gesichert/)).toBeVisible({ timeout: 10000 });
  await context.setOffline(false);

  // Sitzung läuft ab / anderes Konto meldet sich ohne Abmelden an
  await context.clearCookies();
  await login(page, b.email, b.password);
  await onboard(page);
  await page.goto("/workout");
  await expect(page.getByRole("heading", { name: "Kein laufendes Training" })).toBeVisible();
  await page.waitForTimeout(3000);
  const { data: bSessions } = await admin().from("workout_sessions").select("id").eq("user_id", b.id);
  expect(bSessions).toHaveLength(0);

  // Konto A meldet sich wieder an: sein Training ist noch da und wird übertragen
  await context.clearCookies();
  await login(page, a.email, a.password);
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /Satz 1 als offen markieren/ })).toBeVisible();
  await waitSynced(page);
  const { data: aSets } = await admin().from("workout_sets").select("reps").eq("user_id", a.id).not("completed_at", "is", null);
  expect(aSets).toEqual([{ reps: 12 }]);
});

test("Pausentimer anhalten, Satztyp wechseln, RPE statt RIR @mobile", async ({ page }) => {
  const u = await createConfirmedUser("timer");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training");
  await page.getByRole("button", { name: /starten$/ }).first().click();
  await expect(page).toHaveURL(/\/workout$/);
  const name = await completeSet(page, 1, "30", "10");
  const timer = page.getByRole("timer");
  await expect(timer).toBeVisible();
  await timer.getByRole("button", { name: "Pause anhalten" }).click();
  await expect(timer.getByText("Pause angehalten")).toBeVisible();
  const frozen = await timer.locator("p.text-2xl").innerText();
  await page.waitForTimeout(1500);
  await expect(timer.locator("p.text-2xl")).toHaveText(frozen);
  await timer.getByRole("button", { name: "Pause fortsetzen" }).click();
  await expect(timer.getByText("Pause angehalten")).toHaveCount(0);
  await timer.getByRole("button", { name: "Überspringen" }).click();

  // Satz 2 zum Drop-Satz machen (Arbeitssatz → Aufwärmsatz → Drop-Satz)
  const { card } = await firstExercise(page);
  await card.getByRole("button", { name: `${name}, Satz 2: Satztyp Arbeitssatz, antippen zum Ändern` }).click();
  await card.getByRole("button", { name: `${name}, Aufwärmsatz: Satztyp Aufwärmsatz, antippen zum Ändern` }).last().click();
  await expect(card.getByRole("button", { name: `${name}, Drop-Satz: Satztyp Drop-Satz, antippen zum Ändern` })).toBeVisible();

  // RPE-Eingabe wird als RIR gespeichert
  await card.getByRole("button", { name: "Anstrengung als RPE anzeigen" }).click();
  await card.getByLabel(`${name}, Satz 1: RPE, Anstrengung 1 bis 10 (optional)`).fill("8");
  await waitSynced(page);
  const { data } = await admin().from("workout_sets").select("rir, set_type").eq("user_id", u.id).not("completed_at", "is", null);
  expect(data).toEqual([{ rir: 2, set_type: "working" }]);
});
