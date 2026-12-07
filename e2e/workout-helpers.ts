import type { Page } from "@playwright/test";

/** Füllt alle Sätze der ersten Übung aus und hakt sie ab. */
export async function fillAndCompleteFirstExercise(page: Page, weight: string, reps: string) {
  const card = page.locator("main section").first();
  const name = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");
  const kgInputs = card.getByLabel(/Satz \d+: Gewicht in kg/);
  const count = await kgInputs.count();
  for (let i = 1; i <= count; i++) {
    await card.getByLabel(`${name}, Satz ${i}: Gewicht in kg`, { exact: true }).fill(weight);
    await card.getByLabel(`${name}, Satz ${i}: Wiederholungen`, { exact: true }).fill(reps);
    await card.getByRole("button", { name: `${name}, Satz ${i} erledigt` }).click();
  }
  return { name, count };
}
