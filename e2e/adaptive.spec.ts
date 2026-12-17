import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

const berlinToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

test.use({ actionTimeout: 10_000 });

// Vier Wochen Daten: Aufnahme = Ziel, Gewicht sinkt trotzdem → Verbrauch höher als angenommen → Vorschlag +250 kcal.
test("Adaptives Kalorienziel: Vorschlag, Übernehmen, Rückgängig @mobile @desktop", async ({ page }) => {
  test.setTimeout(60_000);
  const u = await createConfirmedUser("adaptive");
  await login(page, u.email, u.password);
  await onboard(page);
  const db = admin();
  const today = berlinToday();
  const { data: t } = await db.from("nutrition_targets").select("id, kcal").eq("user_id", u.id).single();
  await db.from("nutrition_targets").update({ effective_from: addDays(today, -40) }).eq("id", t!.id);
  const logs = [];
  const weights = [];
  for (let i = 1; i <= 28; i++) {
    const date = addDays(today, -i);
    logs.push({ id: crypto.randomUUID(), user_id: u.id, logged_date: date, meal_slot: "lunch", name_snapshot: "Testessen", kcal: t!.kcal });
    weights.push({ user_id: u.id, measured_on: date, weight_kg: Math.round((78 + i * 0.07) * 100) / 100 });
  }
  expect((await db.from("food_logs").insert(logs)).error).toBeNull();
  await db.from("weight_logs").delete().eq("user_id", u.id).lt("measured_on", today);
  expect((await db.from("weight_logs").insert(weights)).error).toBeNull();

  await page.goto("/nutrition");
  const card = page.getByRole("region", { name: "Vorschlag: Kalorienziel anpassen" });
  await expect(card).toBeVisible();
  await expect(card.getByText(`statt ${t!.kcal.toLocaleString("de-DE")} kcal (+ 250 kcal)`)).toBeVisible();
  // Per Tastatur öffnen: auf dem kleinen Handy liegt die Zeile direkt über der festen Navigation.
  await card.getByText("Warum?").press("Enter");
  await expect(card.getByText(/an 28 von 28 Tagen/)).toBeVisible();
  await card.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByRole("status").getByText(/Ziel heute angepasst/)).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(page.getByText(`${(t!.kcal + 250).toLocaleString("de-DE")} kcal`, { exact: false }).first()).toBeVisible();

  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(page.getByText(/Ziel heute angepasst/)).toHaveCount(0);
  // Herleitung des Ziels liegt unter „Ziele und Einstellungen“.
  await page.goto("/nutrition/goals");
  await page.locator("summary", { hasText: /^Berechnung$/ }).filter({ visible: true }).press("Enter");
  await expect(page.getByText(/Automatische Anpassung: Dein Ziel wurde heute geändert/)).toBeVisible();
  const { data: rows } = await db.from("nutrition_targets").select("kcal, method").eq("user_id", u.id).order("created_at");
  expect(rows!.map((r) => r.method)).toEqual(["formula", "adaptive", "formula"]);
  expect(rows![2].kcal).toBe(t!.kcal);
});

test("Adaptives Kalorienziel: ohne genug Daten nur Begründung @mobile", async ({ page }) => {
  const u = await createConfirmedUser("adaptive-few");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition/goals");
  await page.locator("summary", { hasText: /^Berechnung$/ }).filter({ visible: true }).press("Enter");
  await expect(page.getByText("Automatische Anpassung: noch nicht genug Daten.")).toBeVisible();
  await page.goto("/nutrition");
  await expect(page.getByTestId("kcal-remaining")).toBeVisible();
  await expect(page.getByRole("region", { name: "Vorschlag: Kalorienziel anpassen" })).toHaveCount(0);
});
