import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

async function counts(userId: string) {
  const db = admin();
  const [w, n, g, p] = await Promise.all([
    db.from("weight_logs").select("id", { count: "exact", head: true }).eq("user_id", userId),
    db.from("nutrition_targets").select("id", { count: "exact", head: true }).eq("user_id", userId),
    db.from("user_goals").select("id", { count: "exact", head: true }).eq("user_id", userId),
    db.from("training_plans").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  return { weights: w.count, targets: n.count, goals: g.count, plans: p.count };
}

/** Assistent bis zur Vorschau: Kraft, Fortgeschritten, 4 Tage, Homegym ohne Equipment (Fehler) → Kurzhanteln + Bank, Priorität Brust. */
async function walkToPreview(page: Page) {
  await page.goto("/training/new");
  await page.getByRole("link", { name: /Plan aus deinen Angaben generieren/ }).click();
  await expect(page).toHaveURL(/\/training\/generate$/);
  await expect(page.getByText("Plan generieren")).toBeVisible();
  await expect(page.getByText("1 / 4")).toBeVisible();
  // Vorbelegt mit den Onboarding-Angaben
  await expect(page.getByRole("radio", { name: /Muskelaufbau/ })).toBeChecked();
  await page.getByRole("radio", { name: /^Kraftsteigerung/ }).click();
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByText("2 / 4")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Einsteiger/ })).toBeChecked();
  await page.getByRole("radio", { name: /Fortgeschritten/ }).click();
  await page.getByRole("radiogroup", { name: "Trainingstage" }).getByRole("radio", { name: "4" }).click();
  await page.getByRole("radiogroup", { name: "Trainingsort" }).getByRole("radio", { name: "Homegym" }).click();
  await page.getByRole("button", { name: "Weiter" }).click();
  // Homegym ohne Equipment: bleibt auf dem Schritt und erklärt warum
  await expect(page.getByText("Wähle dein verfügbares Equipment.")).toBeVisible();
  await expect(page.getByText("2 / 4")).toBeVisible();
  const equipment = page.getByRole("group", { name: "Equipment" });
  await equipment.getByRole("checkbox", { name: "Kurzhanteln" }).click();
  await equipment.getByRole("checkbox", { name: "Hantelbank" }).click();
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByText("3 / 4")).toBeVisible();
  await page.getByRole("group", { name: "Prioritäten" }).getByRole("checkbox", { name: "Brust" }).click();
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByText("4 / 4")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dein neuer Plan" })).toBeVisible();
  const preview = page.getByRole("region", { name: "Vorschau deines Plans" });
  await expect(preview.getByText("Sätze/Woche")).toBeVisible();
  await expect(preview.getByRole("img", { name: /^Beanspruchte Muskeln/ })).toBeVisible();
  await expect(preview.getByText("Priorität").first()).toBeVisible();
  await preview.getByText("Warum dieser Plan?").click();
  return preview;
}

test("Plan generieren: Assistent mit Vorschau, „Nur speichern“ legt einen inaktiven Plan an, Körper- und Ernährungsdaten bleiben unverändert @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("gen");
  await login(page, u.email, u.password);
  await onboard(page);
  const before = await counts(u.id);
  const { data: activeBefore } = await admin().from("training_plans").select("id").eq("user_id", u.id).eq("is_active", true).single();

  await walkToPreview(page);
  // Doppeltes Tippen legt nur einen Plan an
  await page.getByRole("button", { name: "Nur speichern" }).dblclick();
  await expect(page).toHaveURL(/\/training\/plans\/[0-9a-f-]{36}\?saved=1/, { timeout: 15000 });

  const after = await counts(u.id);
  expect(after).toEqual({ ...before, plans: before.plans! + 1 });
  const { data: plans } = await admin().from("training_plans").select("id, is_active, source").eq("user_id", u.id).order("created_at");
  expect(plans!.find((p) => p.id === activeBefore!.id)!.is_active).toBe(true);
  const created = plans!.at(-1)!;
  expect(created).toMatchObject({ is_active: false, source: "generated" });
  // Der neue Plan hat 4 Tage; die Trainingsangaben werden für das nächste Mal gemerkt
  const { data: version } = await admin().from("training_plan_versions").select("id").eq("plan_id", created.id).single();
  const { data: days } = await admin().from("training_days").select("id").eq("plan_version_id", version!.id);
  expect(days!.length).toBe(4);
  const { data: prefs } = await admin().from("training_preferences").select("days_per_week, location, experience").eq("user_id", u.id).single();
  expect(prefs).toMatchObject({ days_per_week: 4, location: "home", experience: "intermediate" });
});

test("Plan generieren: „Plan aktivieren“ macht ihn zum aktiven Plan, „Bearbeiten“ öffnet den Vorschlag als Entwurf @mobile", async ({ page }) => {
  const u = await createConfirmedUser("gen2");
  await login(page, u.email, u.password);
  await onboard(page);

  // Im Editor anpassen: nichts wird gespeichert, der Editor zeigt den Vorschlag
  await walkToPreview(page);
  const before = await counts(u.id);
  await page.getByRole("button", { name: "Bearbeiten" }).click();
  await expect(page).toHaveURL(/\/training\/builder\?entwurf=generator$/);
  await expect(page.getByText("Dein generierter Plan ist geladen.")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(4);
  await expect(page.getByLabel("Name des Plans")).not.toHaveValue("Mein eigener Plan");
  expect(await counts(u.id)).toEqual(before);
  // Abbrechen verwirft den Entwurf nach Rückfrage und führt zurück zum Generator
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: "Verwerfen" }).click();
  await expect(page).toHaveURL(/\/training\/generate$/);

  // Aktivieren
  await walkToPreview(page);
  await page.getByRole("button", { name: "Plan aktivieren" }).click();
  await expect(page).toHaveURL(/\/training\?updated=generated$/, { timeout: 15000 });
  await expect(page.getByText("Dein neuer Plan ist aktiv.")).toBeVisible();
  const { data: active } = await admin().from("training_plans").select("id, source").eq("user_id", u.id).eq("is_active", true);
  expect(active).toHaveLength(1);
  expect(active![0].source).toBe("generated");
  const { count } = await admin().from("training_plans").select("id", { count: "exact", head: true }).eq("user_id", u.id);
  expect(count).toBe(2);
});
