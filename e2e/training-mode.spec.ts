import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { startNextUnit } from "./workout-helpers";

/** Namen der Übungen in der Reihenfolge der Übungsleiste. */
async function navNames(page: Page) {
  const labels = await page
    .getByRole("navigation", { name: "Übungen dieses Trainings" })
    .getByRole("button", { name: /^\d+\. / })
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));
  return labels.map((l) => l.replace(/^\d+\.\s*/, "").replace(/: (offen|angefangen|erledigt|übersprungen)$/, ""));
}

function seconds(text: string) {
  const m = /(−?)(\d+):(\d{2})/.exec(text);
  if (!m) throw new Error(`keine Zeit in ${text}`);
  return (m[1] ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

test("Trainingsmodus: Übungsleiste, Rückgängig, Pausentimer, Reihenfolge per Drag-and-drop, Einstellungen @mobile @desktop", async ({ page }) => {
  test.setTimeout(90000);
  const u = await createConfirmedUser("tmode");
  await login(page, u.email, u.password);
  await onboard(page);
  await startNextUnit(page);

  const nav = page.getByRole("navigation", { name: "Übungen dieses Trainings" });
  const card = page.locator("main section").first();
  const heading = card.getByRole("heading", { level: 2 });
  const names = await navNames(page);
  expect(names.length).toBeGreaterThan(2);
  const [first, second] = names;
  await expect(heading).toHaveText(first);

  // Übungsleiste: Antippen wechselt sofort, „Vorherige Übung“ unten zurück
  await nav.getByRole("button", { name: `2. ${second}: offen` }).click();
  await expect(heading).toHaveText(second);
  await expect(nav.getByRole("button", { name: `2. ${second}: offen` })).toHaveAttribute("aria-current", "step");
  await page.getByRole("button", { name: "Vorherige Übung" }).click();
  await expect(heading).toHaveText(first);
  await expect(page.getByRole("button", { name: `Nächste Übung: ${second}` })).toBeVisible();

  // Abhaken startet die Pause; „Rückgängig“ nimmt Haken und Pause zurück, Werte bleiben
  const kg = card.getByLabel(`${first}, Satz 1: Gewicht in kg`, { exact: true });
  await kg.fill("40");
  await card.getByLabel(`${first}, Satz 1: Wiederholungen`, { exact: true }).fill("10");
  await card.getByRole("button", { name: `${first}, Satz 1 erledigt` }).click();
  const timer = page.getByRole("timer", { name: "Satzpause" });
  await expect(timer).toBeVisible();
  await expect(nav.getByRole("button", { name: `1. ${first}: angefangen` })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Satz 1 erledigt" })).toBeVisible();
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(timer).toHaveCount(0);
  await expect(card.getByRole("button", { name: `${first}, Satz 1 erledigt` })).toHaveAttribute("aria-pressed", "false");
  await expect(kg).toHaveValue("40");

  // Pausentimer: verlängern, anhalten (Zeit steht), fortsetzen, überspringen
  await card.getByRole("button", { name: `${first}, Satz 1 erledigt` }).click();
  await expect(timer).toBeVisible();
  const time = timer.getByTestId("rest-time");
  const t0 = seconds(await time.innerText());
  await timer.getByRole("button", { name: "Pause 15 Sekunden länger" }).click();
  await expect.poll(async () => seconds(await time.innerText())).toBeGreaterThanOrEqual(t0 + 12);
  await timer.getByRole("button", { name: "Pause anhalten" }).click();
  await expect(timer.getByText("Pause angehalten")).toBeVisible();
  const frozen = await time.innerText();
  await page.waitForTimeout(1500);
  await expect(time).toHaveText(frozen);
  await timer.getByRole("button", { name: "Pause fortsetzen" }).click();
  await timer.getByRole("button", { name: "Überspringen" }).click();
  await expect(timer).toHaveCount(0);

  // Reihenfolge: Griff der ersten Übung hinter die zweite ziehen
  await page.getByRole("button", { name: `Optionen für ${first}` }).click();
  await page.getByRole("button", { name: "Reihenfolge ändern" }).click();
  const sheet = page.getByRole("dialog", { name: "Reihenfolge ändern" });
  const rows = sheet.locator("li[data-sortable]");
  await expect(rows).toHaveCount(names.length);
  await page.waitForTimeout(400); // Sheet-Animation abwarten, sonst stimmen die Positionen nicht
  const handle = (await rows.nth(0).locator("[data-drag-handle]").boundingBox())!;
  const target = (await rows.nth(1).boundingBox())!;
  const x = handle.x + handle.width / 2;
  const y0 = handle.y + handle.height / 2;
  const y1 = target.y + target.height * 0.75;
  await page.mouse.move(x, y0);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x, y0 + ((y1 - y0) * i) / 10);
  await page.mouse.up();
  await expect.poll(() => navNames(page)).toEqual([second, first, ...names.slice(2)]);
  // Pfeile als Alternative ohne Ziehen: wieder zurück
  await sheet.getByRole("button", { name: `${first} nach oben` }).click();
  await expect.poll(() => navNames(page)).toEqual(names);
  await sheet.getByRole("button", { name: `${first} nach unten` }).click();
  await expect.poll(() => navNames(page)).toEqual([second, first, ...names.slice(2)]);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  // Die angefangene Übung bleibt ausgewählt, auch an neuer Position
  await expect(heading).toHaveText(first);

  // Einstellungen: Name ändern, RIR-Spalte ausblenden
  await page.getByRole("button", { name: "Trainingseinstellungen" }).click();
  const settings = page.getByRole("dialog", { name: "Training" });
  await settings.getByLabel("Name").fill("Push schwer");
  await settings.getByLabel("Name").press("Tab");
  await settings.getByRole("button", { name: /RIR erfassen/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Push schwer");
  await expect(card.getByLabel(/Wiederholungen in Reserve/)).toHaveCount(0);

  // Abschließen mit offenen Sätzen fragt nach; gespeichert werden Name und Reihenfolge
  await page.getByRole("button", { name: "Beenden", exact: true }).click();
  await expect(page.getByText(/Sätze offen/)).toBeVisible();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });
  const { data: session } = await admin().from("workout_sessions").select("id, name").eq("user_id", u.id).single();
  expect(session!.name).toBe("Push schwer");
  const { data: sets } = await admin().from("workout_sets").select("id").eq("user_id", u.id).not("completed_at", "is", null);
  expect(sets).toHaveLength(1);
  const { data: exercises } = await admin().from("workout_exercises").select("position, exercise_id").eq("session_id", session!.id).order("position");
  expect(exercises!.length).toBe(names.length);
});
