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

/** Öffnet die Tagesansicht der n-ten Einheit (Karte antippen; vor der Hydration lädt der Link `?tag=` und öffnet sie ebenso). */
export async function openUnit(page: Page, index = 0) {
  await page.locator("#units-list > li").filter({ visible: true }).nth(index).locator(":scope > a").click();
  return openDayView(page);
}

/** Öffnet die Tagesansicht einer Einheit über ihre Karte (Name) und liefert die Ansicht. */
export async function openDay(page: Page, name: string) {
  await unitRow(page, name).locator(":scope > a").click();
  return openDayView(page);
}

/** Die geöffnete Tagesansicht (Vollbild über der Übersicht). */
export async function openDayView(page: Page) {
  const view = page.locator('[role="dialog"][aria-modal="true"]');
  await view.waitFor();
  return view;
}

/**
 * Startet die nächste Plan-Einheit: Karte mit „Als Nächstes“ (sonst die erste) öffnen, dort „Training starten“.
 * Die Trainingsseite hat oben keinen eigenen Startbereich.
 */
export async function startNextUnit(page: Page) {
  await page.goto("/training");
  const rows = page.locator("#units-list > li").filter({ visible: true });
  const next = rows.filter({ has: page.getByText("Als Nächstes", { exact: true }) });
  const row = (await next.count()) ? next.first() : rows.first();
  await row.locator(":scope > a").click();
  const view = await openDayView(page);
  await view.getByRole("button", { name: "Training starten" }).click();
  await page.waitForURL(/\/workout$/);
}

/** Startet eine bestimmte Einheit über ihre Karte und die Tagesansicht. */
export async function startUnit(page: Page, name: string) {
  const view = await openDay(page, name);
  await view.getByRole("button", { name: "Training starten" }).click();
  await page.waitForURL(/\/workout$/);
}

/** Name der Einheit, die in der Liste als „Als Nächstes“ markiert ist. */
export async function nextUnitName(page: Page) {
  const row = page.locator("#units-list > li").filter({ visible: true }).filter({ has: page.getByText("Als Nächstes", { exact: true }) });
  return (await row.locator(":scope > a span.truncate").first().innerText()).trim();
}

/** Zeile einer Einheit in der Einheitenliste der Trainingsseite. */
export function unitRow(page: Page, name: string) {
  return page.locator("#units-list > li").filter({ visible: true }).filter({ has: page.getByText(name, { exact: true }) });
}

/** Zeigt im Trainingsmodus die n-te Übung (1-basiert) über die Übungsleiste oben. */
export async function showExercise(page: Page, n: number) {
  await page.getByRole("navigation", { name: "Übungen dieses Trainings" }).getByRole("button", { name: new RegExp(`^${n}\\. `) }).click();
}
