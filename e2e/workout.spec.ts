import { expect, test } from "@playwright/test";
import { fillAndCompleteFirstExercise, openUnit, showExercise, startNextUnit } from "./workout-helpers";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

test("Plan-Training: Sätze, Pause, Abschluss, Auswertung, Vorbelegung @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("workout");
  await login(page, u.email, u.password);
  await onboard(page);

  await startNextUnit(page);
  await expect(page).toHaveURL(/\/workout$/);
  const dayName = await page.getByRole("heading", { level: 1 }).innerText();

  const { name, count } = await fillAndCompleteFirstExercise(page, "60", "8");
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("button", { name: "Überspringen" }).click();
  await expect(page.getByRole("timer")).toHaveCount(0);

  // Übung fertig → Spotter springt zur nächsten offenen Übung
  await expect(page.locator("main section").first().getByRole("heading", { level: 2 })).not.toHaveText(name);

  // Übersteht einen Reload; die erledigte Übung ist in der Übungsleiste markiert und bleibt erreichbar
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Übungen dieses Trainings" }).getByRole("button", { name: `1. ${name}: erledigt` })).toBeVisible();
  await showExercise(page, 1);
  await expect(page.getByRole("button", { name: `${name}, Satz 1 abgehakt` })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Beenden" }).click();
  await expect(page.getByText(/Sätze offen/)).toBeVisible();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });
  await expect(page.getByText("Teilweise absolviert")).toBeVisible();
  const sessionUrl = page.url().replace(/\?.*$/, "");
  await expect(page.getByText("Für das nächste Mal")).toBeVisible();
  await expect(page.getByText("Trainierte Muskelgruppen")).toBeVisible();

  // Trainingsbild: wird auf dem Gerät erzeugt (PNG 1080×1920) und kann gespeichert werden.
  await page.getByRole("button", { name: "Als Bild teilen" }).click();
  const shareImage = page.getByRole("img", { name: /^Trainingsbild:/ });
  await expect(shareImage).toBeVisible({ timeout: 10000 });
  expect(await shareImage.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1080, 1920]);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Bild speichern" }).click();
  expect((await download).suggestedFilename()).toMatch(/^spotter-training-\d{4}-\d{2}-\d{2}\.png$/);
  await page.getByRole("button", { name: "Schließen" }).click();

  const { data: sessions } = await admin().from("workout_sessions").select("status, finalized_at, completion_ratio").eq("user_id", u.id);
  expect(sessions).toHaveLength(1);
  expect(sessions![0].status).toBe("partial");
  expect(sessions![0].finalized_at).not.toBeNull();
  const { data: recs } = await admin().from("progression_recommendations").select("status").eq("user_id", u.id);
  expect(recs).toHaveLength(1);

  // Nächstes Training desselben Tags: Vorbelegung aus Empfehlung/letzter Leistung
  await page.goto("/training");
  // Einheit ist (teilweise) erledigt: Start der bewusst gewählten Einheit liegt in ihrer aufgeklappten Zeile
  const row = page.locator("li").filter({ has: page.locator("summary", { hasText: dayName }) });
  await expect(row.getByText("Teilweise absolviert")).toBeVisible();
  await openUnit(page, await page.locator("#units-list details").evaluateAll((ds, n) => ds.findIndex((d) => d.querySelector("summary")?.textContent?.includes(n as string)), dayName));
  await row.getByRole("button", { name: "Starten", exact: true }).click();
  await expect(page).toHaveURL(/\/workout$/);
  const card = page.locator("main section").first();
  await expect(card.getByLabel(`${name}, Satz 1: Gewicht in kg`)).toHaveValue("60");
  // Letzte Leistung steht direkt unter den Sätzen
  const last = card.getByRole("region", { name: "Letztes Training" });
  await expect(last.getByText("60 kg × 8").first()).toBeVisible();
  await expect(card.getByRole("button", { name: "Empfehlung vorbelegt" })).toBeVisible();
  expect(count).toBeGreaterThan(0);

  // Verwerfen ohne erledigte Sätze
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Training verwerfen" }).click();
  await expect(page).toHaveURL(/\/today/);
  await expect(page.getByText(/ist noch nicht beendet/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hier fortsetzen" })).toHaveCount(0);
  const { data: after } = await admin().from("workout_sessions").select("id").eq("user_id", u.id);
  expect(after).toHaveLength(1);

  // Nachträglich korrigieren: Gewicht von Satz 1 ändern → neu ausgewertet
  await page.goto(sessionUrl);
  await page.getByRole("button", { name: "Korrigieren" }).click();
  await expect(page).toHaveURL(/\/workout$/);
  await expect(page.getByText("Korrektur", { exact: true })).toBeVisible();
  await page.locator("main section").first().getByLabel(`${name}, Satz 1: Gewicht in kg`, { exact: true }).fill("70");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page).toHaveURL(/edited=1/, { timeout: 15000 });
  await expect(page.getByText("70×8", { exact: true })).toBeVisible();
  const { data: edited } = await admin().from("workout_sessions").select("finalized_at, finished_at").eq("user_id", u.id).single();
  expect(edited!.finalized_at).not.toBeNull();
  const { data: recs2 } = await admin().from("progression_recommendations").select("status").eq("user_id", u.id);
  expect(recs2).toHaveLength(1); // alte Empfehlung ersetzt, nicht dupliziert

  // Löschen
  await page.getByRole("button", { name: "Löschen" }).click();
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page).toHaveURL(/\/training\/history$/);
  await expect(page.getByText("Noch keine Trainings erfasst.")).toBeVisible();
  const { data: gone } = await admin().from("personal_records").select("id").eq("user_id", u.id);
  expect(gone).toEqual([]);
});

test("Freies Training offline erfassen und später synchronisieren @mobile", async ({ page, context }) => {
  const u = await createConfirmedUser("offline");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/training");
  await page.getByRole("button", { name: "Freies Training starten" }).click();
  await expect(page).toHaveURL(/\/workout$/);
  await page.getByRole("button", { name: "Übung hinzufügen" }).click();
  await page.getByRole("dialog").getByLabel("Übung suchen").fill("Bankdrücken Langhantel");
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: "Favorit: Bankdrücken (Langhantel)", exact: true }).click();
  await picker.getByLabel("Übung suchen").fill("");
  await picker.getByRole("button", { name: "Favoriten", exact: true }).click();
  await expect(picker.getByRole("button", { name: "Favorit: Bankdrücken (Langhantel)", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("dialog").getByRole("button", { name: /^Bankdrücken \(Langhantel\)/ }).first().click();
  await expect(page.getByRole("heading", { name: /Bankdrücken \(Langhantel\)/ })).toBeVisible();

  await context.setOffline(true);
  const { count } = await fillAndCompleteFirstExercise(page, "50,5", "10");
  expect(count).toBe(3); // neue Übung ohne Historie: 3 Sätze
  await expect(page.getByText(/Offline – auf dem Gerät gesichert/)).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Überspringen" }).click();
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page.getByRole("heading", { name: "Training gespeichert" })).toBeVisible();
  await expect(page.getByText(/sobald du wieder online bist/)).toBeVisible();

  await context.setOffline(false);
  // Wieder online: Meldung ohne Warnung, danach automatisch zur Auswertung
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 30000 });
  await expect
    .poll(async () => (await admin().from("workout_sessions").select("status, finalized_at").eq("user_id", u.id)).data, { timeout: 20000 })
    .toEqual([expect.objectContaining({ status: "completed" })]);
  const { data: sets } = await admin().from("workout_sets").select("weight_kg, reps").eq("user_id", u.id);
  expect(sets!.map((s) => [Number(s.weight_kg), s.reps])).toEqual([[50.5, 10], [50.5, 10], [50.5, 10]]);

  await page.goto("/training/history");
  await expect(page.getByText("Spontan absolviert")).toBeVisible();
});
