import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

const berlinToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

test.use({ actionTimeout: 10_000 });

type Set = [weight: number, reps: number, rir?: number | null, type?: string];

/** Abgeschlossene Einheit mit einer Übung und den angegebenen Sätzen (17 Uhr UTC am Tag). */
async function insertSession(db: ReturnType<typeof admin>, userId: string, day: string, exerciseId: string, sets: Set[], status = "completed") {
  const sid = crypto.randomUUID();
  const at = `${day}T17:00:00Z`;
  const end = `${day}T18:00:00Z`;
  expect((await db.from("workout_sessions").insert({ id: sid, user_id: userId, name: "Test", is_spontaneous: true, status, started_at: at, finished_at: end, finalized_at: end })).error).toBeNull();
  const weId = crypto.randomUUID();
  expect((await db.from("workout_exercises").insert({ id: weId, session_id: sid, user_id: userId, position: 0, exercise_id: exerciseId })).error).toBeNull();
  const rows = sets.map(([w, r, rir = null, type = "working"], i) => ({ id: crypto.randomUUID(), workout_exercise_id: weId, user_id: userId, position: i, set_type: type, weight_kg: w, reps: r, rir, completed_at: end }));
  expect((await db.from("workout_sets").insert(rows)).error).toBeNull();
}

async function openStrength(page: Page) {
  await page.goto("/progress");
  await expect(page.getByRole("tab", { name: "Kraft" })).toHaveAttribute("aria-selected", "true");
}

test("Kraftanalyse: Graph, Zeiträume, Kennzahlen, Auswahl, Anpinnen, Verlauf @mobile @desktop", async ({ page }) => {
  test.setTimeout(90_000);
  const u = await createConfirmedUser("strength");
  await login(page, u.email, u.password);
  await onboard(page);
  const db = admin();
  const today = berlinToday();

  // Bankdrücken: 6 Einheiten in 3 Monaten, steigend; dazu eine alte Einheit vor 5 Monaten.
  await insertSession(db, u.id, addDays(today, -150), "barbell_bench_press", [[70, 8]]);
  const bench: [number, Set[]][] = [
    [-80, [[40, 10, null, "warmup"], [75, 8, 2], [75, 8, 1]]],
    [-65, [[77.5, 8, 2], [77.5, 7, 1]]],
    [-50, [[80, 8, 1], [80, 7, 0]]],
    [-35, [[80, 9, 1], [80, 8, 0]]],
    [-20, [[82.5, 8, 1], [82.5, 7, 0]]],
    [-6, [[85, 8, 1], [85, 7, 0], [60, 15, null, "drop"]]],
  ];
  for (const [d, sets] of bench) await insertSession(db, u.id, addDays(today, d), "barbell_bench_press", sets);
  // Klimmzüge (Körpergewicht) und Kniebeuge (zwei Einheiten, zu wenig für eine Veränderung)
  for (const [d, r] of [[-30, 6], [-16, 7], [-3, 8]] as const) await insertSession(db, u.id, addDays(today, d), "pull_up", [[0, r, 1], [0, r - 1, 0]]);
  for (const d of [-12, -5]) await insertSession(db, u.id, addDays(today, d), "back_squat", [[100, 5, 2]]);

  await openStrength(page);
  const card = page.getByRole("region", { name: "Bankdrücken (Langhantel)" });
  // Standard: die in den letzten 3 Monaten am häufigsten trainierte Übung
  await expect(card).toBeVisible();
  await expect(card.getByText("Geschätztes 1RM")).toBeVisible();
  // Aktuell: 85 × 8 @1 → 85 × (1 + 9/30) = 110,5 kg; erste Einheit im Zeitraum 75 × 8 @2 → 100 kg
  await expect(card.getByTestId("strength-current")).toHaveText("110,5 kg");
  await expect(card.getByTestId("strength-change")).toHaveText("+10,5 kg · +10,5 %");
  await expect(card.getByTestId("strength-record")).toContainText("110,5 kg");
  await expect(card.getByTestId("strength-trend")).toContainText("Fortschritt");

  // Antippen eines Punkts zeigt Datum, besten Satz und Wert
  const graph = card.getByRole("img", { name: /Bankdrücken \(Langhantel\) · Geschätztes 1RM · 3 Monate/ });
  // Die Linie erscheint erst nach dem Messen der Breite im Browser (Beleg für fertige Hydration).
  await expect(graph.locator("svg path").first()).toBeAttached();
  await graph.scrollIntoViewIfNeeded();
  const box = (await graph.boundingBox())!;
  await page.mouse.click(box.x + box.width - 14, box.y + box.height / 2);
  const tip = page.getByTestId("strength-tooltip");
  await expect(tip).toContainText("85 kg × 8");
  await expect(tip).toContainText("RIR 1");
  await expect(tip).toContainText("110,5 kg");
  await expect(tip).toContainText("Bestleistung");

  // Kennzahl wechseln: maximales Gewicht
  await card.getByRole("radio", { name: "Maximales Gewicht" }).click();
  await expect(card.getByTestId("strength-current")).toHaveText("85 kg");
  await expect(card.getByTestId("strength-change")).toHaveText("+10 kg · +13,3 %");
  // Volumen: 85×8 + 85×7 + 60×15 (Drop-Satz zählt nicht) = 1.275 kg
  await card.getByRole("radio", { name: "Trainingsvolumen" }).click();
  await expect(card.getByTestId("strength-current")).toHaveText("1.275 kg");

  // Zeitraum 1 Monat: nur 2 Einheiten → keine Veränderung, Hinweis statt Zahl
  await card.getByRole("radio", { name: "1 Monat" }).click();
  await expect(card.getByTestId("strength-change")).toHaveCount(0);
  await expect(card.getByText(/Veränderung ab 3 Einheiten im Zeitraum \(bisher 2\)/)).toBeVisible();
  // Gesamt: kein Vorzeitraum
  await card.getByRole("radio", { name: "Gesamt" }).click();
  await expect(card.getByTestId("strength-previous")).toContainText("Bei „Gesamt“ kein Vorzeitraum");
  // 6 Monate: Vorzeitraum hat zu wenige Einheiten
  await card.getByRole("radio", { name: "6 Monate" }).click();
  await expect(card.getByTestId("strength-previous")).toContainText("Je Zeitraum ab 2 Einheiten");

  // Trainingshistorie: neueste zuerst, Rekord markiert, Aufwärm- und Drop-Sätze ausgelassen
  const history = card.getByTestId("strength-history");
  await expect(history.getByRole("listitem").first()).toContainText("Rekord");
  await expect(history.getByRole("listitem").first()).toContainText("85 kg × 7");
  await expect(history.getByText("60 kg × 15")).toHaveCount(0);
  await expect(history.getByRole("listitem")).toHaveCount(5);
  await card.getByRole("button", { name: /Ältere Einheiten zeigen \(2\)/ }).click();
  await expect(history.getByRole("listitem")).toHaveCount(7);

  // Übersicht: alle Übungen, Kniebeuge ohne Veränderung (zu wenige Einheiten)
  const overview = page.getByTestId("strength-overview");
  await expect(overview.getByRole("button")).toHaveCount(3);
  await expect(overview.getByRole("button", { name: /Kniebeuge/ })).toContainText("–");
  await overview.getByRole("button", { name: /Kniebeuge/ }).click();
  await expect(page.getByRole("region", { name: "Kniebeugen (Langhantel)" })).toBeVisible();
  await expect(page).toHaveURL(/uebung=back_squat/);

  // Auswahl: Suche und Muskelfilter
  await page.getByRole("button", { name: /Übung wechseln/ }).click();
  const sheet = page.getByRole("dialog", { name: "Übung wählen" });
  await sheet.getByRole("radio", { name: "Beine" }).click();
  await expect(sheet.getByRole("list", { name: "Trainierte Übungen" }).getByRole("listitem")).toHaveCount(1);
  await sheet.getByRole("radio", { name: "Alle" }).click();
  await sheet.getByLabel("Übung suchen").fill("klimm");
  await expect(sheet.getByRole("list", { name: "Trainierte Übungen" }).getByRole("listitem")).toHaveCount(1);
  // Anpinnen in der Auswahl (gespeichert in der Datenbank)
  await sheet.getByRole("button", { name: /Klimmzüge anpinnen/ }).click();
  await expect(sheet.getByRole("button", { name: /Klimmzüge lösen/ })).toBeVisible();
  await expect
    .poll(async () => (await db.from("exercise_preferences").select("exercise_id, pinned_at").eq("user_id", u.id)).data?.map((r) => [r.exercise_id, r.pinned_at !== null]))
    .toEqual([["pull_up", true]]);
  await sheet.getByRole("button", { name: /^Klimmzüge/ }).first().click();
  const pull = page.getByRole("region", { name: "Klimmzüge" });
  await expect(pull).toBeVisible();
  // Körpergewicht: Wiederholungen statt Gewicht/1RM
  await expect(pull.getByText("Max. Wiederholungen in einem Satz")).toBeVisible();
  await expect(pull.getByTestId("strength-current")).toHaveText("8 Wdh.");
  await expect(pull.getByRole("radio", { name: "Geschätztes 1RM" })).toHaveCount(0);

  // Ohne Parameter steht die angepinnte Übung zuerst
  await page.goto("/progress");
  await expect(page.getByRole("region", { name: "Klimmzüge" })).toBeVisible();
  await page.getByRole("button", { name: "Klimmzüge lösen" }).click();
  await expect.poll(async () => (await db.from("exercise_preferences").select("pinned_at").eq("user_id", u.id).single()).data?.pinned_at ?? null).toBeNull();
});

test("Kraftanalyse ohne Trainingsdaten @mobile", async ({ page }) => {
  const u = await createConfirmedUser("strength-empty");
  await login(page, u.email, u.password);
  await onboard(page);
  await openStrength(page);
  await expect(page.getByRole("heading", { name: "Noch keine Kraftdaten" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Zum Training" })).toBeVisible();
});
