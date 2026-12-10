import { expect, test } from "@playwright/test";
import { createConfirmedUser, login, onboard } from "./helpers";

/**
 * Ungültige Satzeingaben (Jasons Latziehen-Fall): negatives Gewicht, RIR 99, 1,5 Wiederholungen.
 * Erwartet: Meldung am Feld, Haken gesperrt, kein Zurückfallen auf den alten Wert, kein stilles Runden.
 */
test("Ungültige Satzeingaben werden am Feld markiert und sperren das Abhaken @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("setinput");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/training");
  await page.getByRole("button", { name: /(starten|nachholen|vorziehen)$/ }).first().click();
  await expect(page).toHaveURL(/\/workout$/);
  const card = page.locator("main section").first();
  const name = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");
  const field = (n: number, what: string) => card.getByLabel(`${name}, Satz ${n}: ${what}`, { exact: true });
  const check = (n: number) => card.getByRole("button", { name: `${name}, Satz ${n} erledigt` });

  // Satz 1 gültig abhaken
  await field(1, "Gewicht in kg").fill("40,5");
  await field(1, "Wiederholungen").fill("10");
  await check(1).click();
  await expect(card.getByRole("button", { name: `${name}, Satz 1 abgehakt` })).toBeVisible();
  const skip = page.getByRole("button", { name: "Überspringen" });
  if (await skip.isVisible()) await skip.click();

  // Satz 2: −40 kg → Meldung, Feld behält die Eingabe, Haken gesperrt
  const kg2 = field(2, "Gewicht in kg");
  await kg2.fill("-40");
  await kg2.blur();
  await expect(kg2).toHaveValue("-40");
  await expect(kg2).toHaveAttribute("aria-invalid", "true");
  await expect(card.getByRole("alert").filter({ hasText: "Gewicht: kein negativer Wert möglich." })).toBeVisible();
  await expect(check(2)).toBeDisabled();

  // RIR 99 → Meldung statt still 10
  const rir2 = field(2, "Wiederholungen in Reserve (optional)");
  await rir2.fill("99");
  await rir2.blur();
  await expect(rir2).toHaveValue("99");
  await expect(card.getByRole("alert").filter({ hasText: "RIR: erlaubt sind 0 bis 10." })).toBeVisible();

  // 1,5 Wiederholungen → Meldung statt still 2
  const reps2 = field(2, "Wiederholungen");
  await reps2.fill("1,5");
  await reps2.blur();
  await expect(reps2).toHaveValue("1,5");
  await expect(card.getByRole("alert").filter({ hasText: "Wiederholungen: nur ganze Zahlen." })).toBeVisible();
  await expect(check(2)).toBeDisabled();

  // Korrigieren → Meldungen verschwinden, Satz lässt sich abhaken
  await kg2.fill("40");
  await rir2.fill("2");
  await reps2.fill("9");
  await expect(card.getByRole("alert")).toHaveCount(0);
  await expect(check(2)).toBeEnabled();
  await check(2).click();
  await expect(card.getByRole("button", { name: `${name}, Satz 2 abgehakt` })).toBeVisible();
  await expect(kg2).toHaveValue("40");
  await expect(rir2).toHaveValue("2");
  await expect(reps2).toHaveValue("9");
});
