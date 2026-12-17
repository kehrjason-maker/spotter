import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

/**
 * Ernährung 2.0 – Referenztest (Masterprompt §26) und weitere Pflichtabläufe (§27).
 * Alle Werte sind isolierte Testdaten eines eigenen Testkontos, keine Vorgaben der App.
 */

const berlinDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());

async function seed(userId: string) {
  const db = admin();
  const today = berlinDate();
  // Tagesziel 2100 kcal (selbst festgelegt), neuer als das Ziel aus dem Onboarding.
  const t = await db.from("nutrition_targets").insert({ user_id: userId, effective_from: today, kcal: 2100, protein_g: 150, carbs_g: 220, fat_g: 70, method: "manual" });
  expect(t.error).toBeNull();
  // Eigenes Lebensmittel „Berliner“ (Testwerte je 100 g) mit Portion „Stück“ = 65 g.
  const f = await db
    .from("foods")
    .insert({ owner_id: userId, source: "user", name: "Berliner", basis: "100g", kcal: 321.5, carbs_g: 43.08, protein_g: 8, fat_g: 12.77, data_quality: "user" })
    .select("id")
    .single();
  expect(f.error).toBeNull();
  const p = await db.from("user_food_portions").insert({ user_id: userId, food_key: `food:${f.data!.id}`, label: "Stück", grams: 65 });
  expect(p.error).toBeNull();
  // 169 kcal verbrannt (manuelle Aktivität), getrennt vom Gegessenen.
  const a = await db.from("activity_logs").insert({ id: crypto.randomUUID(), user_id: userId, logged_date: today, kind: "run", duration_min: 20, kcal: 169, kcal_method: "user" });
  expect(a.error).toBeNull();
  // Letzte Suche „Berliner“.
  const h = await db.from("food_search_history").insert({ user_id: userId, query: "Berliner", norm: "berliner" });
  expect(h.error).toBeNull();
  return { foodId: f.data!.id as string, today };
}

async function expectOverview(page: Page, v: { eaten: string; remaining: string; burned: string; carbs: string; protein: string; fat: string }) {
  await expect(page.getByTestId("kcal-eaten")).toHaveText(new RegExp(`^${v.eaten}\\s*kcal`));
  await expect(page.getByTestId("kcal-remaining")).toHaveText(v.remaining);
  await expect(page.getByTestId("kcal-burned")).toHaveText(new RegExp(`^${v.burned}\\s*kcal`));
  const macros = page.getByRole("region", { name: "Kalorien und Makros" });
  await expect(macros.getByText(new RegExp(`^${v.carbs} / 220 g`))).toBeVisible();
  await expect(macros.getByText(new RegExp(`^${v.protein} / 150 g`))).toBeVisible();
  await expect(macros.getByText(new RegExp(`^${v.fat} / 70 g`))).toBeVisible();
}

const liveLogs = async (userId: string) => (await admin().from("food_logs").select("id, name_snapshot, kcal, deleted_at").eq("user_id", userId)).data ?? [];

test("Referenztest: Berliner zu Mittagessen hinzufügen und wieder löschen @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("ref");
  await login(page, u.email, u.password);
  await onboard(page);
  await seed(u.id);

  await page.goto("/nutrition");
  await expectOverview(page, { eaten: "0", remaining: "2.100", burned: "169", carbs: "0", protein: "0", fat: "0" });

  // Plus bei Mittagessen öffnet direkt die Erfassung für Mittagessen.
  await page.getByRole("link", { name: "Zu Mittagessen hinzufügen" }).click();
  await expect(page).toHaveURL(/\/nutrition\/add\?.*slot=lunch/);
  await expect(page.getByRole("heading", { name: "Mittagessen" })).toBeVisible();

  // Suche fokussieren → letzte Suchen → „Berliner“ antippen.
  await page.getByLabel("Lebensmittel suchen").click();
  await expect(page.getByRole("button", { name: "Abbrechen" })).toBeVisible();
  await page.getByLabel("Letzte Suchen").getByRole("button", { name: "Berliner", exact: true }).click();
  await expect(page.getByLabel("Lebensmittel suchen")).toHaveValue("Berliner");
  const row = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Berliner: Details" }) });
  await expect(row).toContainText("1 × Stück · 65 g");
  await expect(row).toContainText("209 kcal");

  // Plus → Haken, Zähler 1, kein Dialog.
  await row.getByRole("button", { name: "Berliner auswählen" }).click();
  await expect(row.getByRole("button", { name: "Berliner aus Auswahl entfernen" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("selection-count")).toHaveText("1");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByTestId("save-selection").click();
  await expect(page).toHaveURL(/\/nutrition$/);
  await expectOverview(page, { eaten: "209", remaining: "1.891", burned: "169", carbs: "28,0", protein: "5,2", fat: "8,3" });
  await expect(page.getByTestId("meal-lunch")).toContainText("Berliner");
  await expect.poll(async () => (await liveLogs(u.id)).filter((l) => !l.deleted_at).length, { timeout: 15000 }).toBe(1);

  // Mahlzeit öffnen → Bearbeiten → auswählen → Löschen → Abbrechen.
  await page.getByRole("link", { name: "Mittagessen öffnen" }).click();
  await expect(page).toHaveURL(/\/nutrition\/meal\?.*slot=lunch/);
  await expect(page.getByTestId("meal-kcal")).toContainText("209");
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await page.getByRole("checkbox", { name: "Berliner auswählen" }).click();
  await expect(page.getByText("1 ausgewählt · 209 kcal")).toBeVisible();
  await page.getByRole("button", { name: "Löschen", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "1 Lebensmittel löschen?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Abbrechen" }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByRole("checkbox", { name: "Berliner abwählen" })).toBeVisible();
  expect((await liveLogs(u.id)).filter((l) => !l.deleted_at)).toHaveLength(1);

  // Jetzt wirklich löschen.
  await page.getByRole("button", { name: "Löschen", exact: true }).click();
  await confirm.getByRole("button", { name: "Löschen", exact: true }).click();
  await expect(page.getByText("Mittagessen ist noch leer")).toBeVisible();
  await expect(page.getByTestId("meal-kcal")).toContainText("0");

  await page.getByRole("button", { name: "Zurück" }).click();
  await expect(page).toHaveURL(/\/nutrition$/);
  await expectOverview(page, { eaten: "0", remaining: "2.100", burned: "169", carbs: "0", protein: "0", fat: "0" });
  await expect(page.getByTestId("meal-lunch")).toContainText("Noch nichts eingetragen");

  // Datenbank: genau ein Eintrag, gelöscht markiert – keine Duplikate.
  await expect.poll(async () => (await liveLogs(u.id)).map((l) => Boolean(l.deleted_at)), { timeout: 15000 }).toEqual([true]);

  // Nach Neuladen derselbe Stand (kein veralteter Cache).
  await page.reload();
  await expectOverview(page, { eaten: "0", remaining: "2.100", burned: "169", carbs: "0", protein: "0", fat: "0" });
});

test("Mehrfachauswahl, Menge ändern, schnelles Tippen, Kopieren und als Mahlzeit speichern @mobile", async ({ page }) => {
  const u = await createConfirmedUser("multi");
  await login(page, u.email, u.password);
  await onboard(page);
  await seed(u.id);

  await page.goto("/nutrition");
  await page.getByRole("link", { name: "Zu Frühstück hinzufügen" }).click();
  const search = page.getByLabel("Lebensmittel suchen");

  // Grundlebensmittel aus der App (ohne Server) + eigenes Lebensmittel, Auswahl bleibt bei neuer Suche.
  await search.fill("Haferflocken");
  await page.getByRole("button", { name: /^Haferflocken.* auswählen$/ }).first().click();
  await expect(page.getByTestId("selection-count")).toHaveText("1");
  await search.fill("Berliner");
  const berliner = page.getByRole("button", { name: "Berliner auswählen" });
  // Schnelles Doppeltippen: hinzufügen und wieder entfernen, nie doppelt.
  await berliner.dblclick();
  await expect(page.getByTestId("selection-count")).toHaveText("1");
  await berliner.click();
  await expect(page.getByTestId("selection-count")).toHaveText("2");

  // Methodenwechsel behält die Auswahl.
  await page.getByRole("tab", { name: "Eigene" }).click();
  await expect(page.getByRole("button", { name: "Berliner aus Auswahl entfernen" })).toBeVisible();
  await page.getByRole("tab", { name: "Suche" }).click();
  await expect(page.getByTestId("selection-count")).toHaveText("2");

  // Neuladen behält die Auswahl (im Gerät gesichert).
  await page.reload();
  await expect(page.getByTestId("selection-count")).toHaveText("2");

  // Auswahl prüfen: Menge des Berliners auf 2 Stück.
  await page.getByTestId("selection-count").click();
  const sel = page.getByRole("dialog", { name: /Auswahl/ });
  await sel.getByRole("button", { name: "Berliner: Menge ändern" }).click();
  await sel.getByLabel("Menge", { exact: true }).fill("2");
  await expect(sel.getByText(/2 × Stück · 130 g · 418 kcal/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("save-selection")).toContainText("2 Lebensmittel speichern");

  await page.getByTestId("save-selection").click();
  await expect(page).toHaveURL(/\/nutrition$/);
  await expect(page.getByTestId("meal-breakfast")).toContainText("Berliner");
  await expect.poll(async () => (await liveLogs(u.id)).filter((l) => !l.deleted_at).length, { timeout: 15000 }).toBe(2);

  // Kopieren nach morgen · Abendessen (Original bleibt).
  await page.getByRole("link", { name: "Frühstück öffnen" }).click();
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await page.getByRole("button", { name: "Alle auswählen" }).click();
  await page.getByRole("button", { name: "Kopieren", exact: true }).click();
  const copy = page.getByRole("dialog", { name: "Kopieren nach" });
  await copy.getByRole("button", { name: "Morgen", exact: true }).click();
  await copy.getByRole("button", { name: "Abendessen", exact: true }).click();
  await copy.getByRole("button", { name: /kopieren$/ }).click();
  await expect(page.getByText("2 Lebensmittel nach Morgen")).toBeVisible();
  await expect.poll(async () => (await liveLogs(u.id)).filter((l) => !l.deleted_at).length, { timeout: 15000 }).toBe(4);

  // Als Mahlzeit speichern und über die Erfassung erneut eintragen.
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await page.getByRole("button", { name: "Alle auswählen" }).click();
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  const save = page.getByRole("dialog", { name: "Als Mahlzeit speichern" });
  await save.getByLabel("Name").fill("Mein Frühstück");
  await save.getByRole("button", { name: "Mahlzeit speichern" }).click();
  await expect(page.getByText("„Mein Frühstück“ gespeichert")).toBeVisible();

  await page.getByRole("link", { name: "Weitere Lebensmittel hinzufügen" }).click();
  await page.getByRole("tab", { name: "Mahlzeiten" }).click();
  await page.getByRole("button", { name: "Mein Frühstück eintragen" }).click();
  await expect(page.getByTestId("selection-count")).toHaveText("2");
});

test("Dieselbe Mahlzeit zweimal hintereinander erfassen (Seite bleibt erhalten) @mobile", async ({ page }) => {
  const u = await createConfirmedUser("twice");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  for (const n of [1, 2]) {
    await page.getByRole("link", { name: "Zu Snacks hinzufügen" }).click();
    await page.getByLabel("Lebensmittel suchen").fill("Apfel");
    await page.getByRole("button", { name: /^Apfel, mit Schale auswählen$/ }).click();
    await expect(page.getByTestId("selection-count")).toHaveText("1");
    await page.getByTestId("save-selection").click();
    await expect(page).toHaveURL(/\/nutrition$/);
    await expect.poll(async () => (await admin().from("food_logs").select("id").eq("user_id", u.id).is("deleted_at", null)).data?.length, { timeout: 15000 }).toBe(n);
  }
});

test("Wasser, Aktivität, Notiz und Einstellungen @mobile", async ({ page }) => {
  const u = await createConfirmedUser("water");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");

  const water = page.getByTestId("water-card");
  await water.getByRole("button", { name: "250 ml", exact: true }).click();
  await water.getByRole("button", { name: "500 ml", exact: true }).click();
  await expect(page.getByTestId("water-total")).toContainText("0,75");
  await expect.poll(async () => (await admin().from("water_logs").select("amount_ml").eq("user_id", u.id)).data?.reduce((s, r) => s + r.amount_ml, 0), { timeout: 10000 }).toBe(750);

  // Ziele: verbrannte kcal nur auf Wunsch addieren.
  await page.goto("/nutrition/goals");
  const sw = page.getByRole("switch", { name: "Verbrannte Kalorien zum Budget addieren" });
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await expect.poll(async () => (await admin().from("nutrition_preferences").select("add_burned_kcal").eq("user_id", u.id).maybeSingle()).data?.add_burned_kcal).toBe(true);
});

test("Fremde Daten bleiben unsichtbar (RLS) @mobile", async ({ page }) => {
  const a = await createConfirmedUser("rls-a");
  const b = await createConfirmedUser("rls-b");
  await seed(a.id);
  await login(page, b.email, b.password);
  await onboard(page);
  await page.goto("/nutrition/add?slot=lunch");
  await page.getByLabel("Lebensmittel suchen").fill("Berliner");
  await expect(page.getByRole("button", { name: "Berliner: Details" })).toHaveCount(0);
  await page.getByLabel("Lebensmittel suchen").click();
  await page.getByLabel("Lebensmittel suchen").fill("");
  await expect(page.getByLabel("Letzte Suchen")).toHaveCount(0);
});
