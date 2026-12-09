import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

/**
 * Essen einsprechen mit dem Test-Anbieter (Server mit MEAL_SCAN_PROVIDER=mock, siehe README).
 * Die Spracherkennung des Browsers wird durch eine Attrappe ersetzt, die einen festen Satz „hört“.
 * Geprüft wird der Ablauf (Diktat → Text → Analyse → Prüfen → Eintragen), nicht die Erkennung selbst.
 */

const SPOKEN = "zwei Eier und eine Scheibe Vollkornbrot";

async function fakeSpeech(page: Page, transcript = SPOKEN) {
  await page.addInitScript((said: string) => {
    class FakeRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      private result(text: string, isFinal: boolean) {
        const r = Object.assign([{ transcript: text }], { isFinal });
        this.onresult?.({ resultIndex: 0, results: Object.assign([r], { length: 1 }) });
      }
      start() {
        // Zwischenstand wie beim echten Diktat
        setTimeout(() => this.result(said.split(" ").slice(0, 2).join(" "), false), 50);
      }
      stop() {
        setTimeout(() => {
          this.result(said, true);
          this.onend?.();
        }, 50);
      }
      abort() {
        this.onend?.();
      }
    }
    // Chromium bietet auch die ungepräfixte Variante an: beide ersetzen.
    const w = window as unknown as { webkitSpeechRecognition: unknown; SpeechRecognition: unknown };
    w.webkitSpeechRecognition = FakeRecognition;
    w.SpeechRecognition = FakeRecognition;
  }, transcript);
}

async function newCode() {
  const code = `E2E-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const { error } = await admin().from("feature_codes").insert({ code, feature: "meal_scan", max_redemptions: 5 });
  if (error) throw error;
  return code;
}

test("Essen einsprechen: Diktat, Analyse, Prüfen, Eintragen mit Rückgängig @mobile @desktop", async ({ page }) => {
  await fakeSpeech(page);
  const u = await createConfirmedUser("meal-voice");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  await expect(page.getByRole("button", { name: "Essen einsprechen" })).toHaveCount(0);
  await page.goto("/nutrition?add=lunch&mode=voice");
  const dlg = page.getByRole("dialog", { name: "Essen einsprechen" });
  await expect(dlg.getByText("Sprach-Erfassung freischalten")).toBeVisible();
  await dlg.getByLabel("Freischaltcode").fill(await newCode());
  await dlg.getByRole("button", { name: "Freischalten" }).click();
  await expect(dlg.getByText("Bevor du deine erste Mahlzeit einsprichst")).toBeVisible();
  await expect(dlg.getByText(/Spotter erhält keine Tonaufnahme/)).toBeVisible();
  await dlg.getByRole("button", { name: "Zustimmen und fortfahren" }).click();

  // Ohne Text keine Analyse
  await expect(dlg.getByRole("button", { name: "Analysieren" })).toBeDisabled();
  await dlg.getByRole("button", { name: "Spracheingabe starten" }).click();
  await expect(dlg.getByTestId("voice-text")).toHaveValue("zwei Eier");
  // „Fertig“ beendet das Diktat und startet die Analyse direkt
  await dlg.getByRole("button", { name: "Fertig", exact: true }).click();
  await expect(dlg.getByRole("heading", { name: "Ergebnis prüfen" })).toBeVisible({ timeout: 20000 });
  await expect(dlg.getByText("Schätzung aus deiner Beschreibung, keine Messung")).toBeVisible();
  const items = dlg.getByRole("region", { name: "Erkannte Lebensmittel" });
  await expect(items.getByText("Ei, hart gekocht")).toBeVisible();
  await expect(items.getByText(/Weizenvollkornbrot/)).toBeVisible();
  // 100 g Ei (155 kcal) + 45 g Vollkornbrot (113 kcal), von Spotter berechnet
  await expect(dlg.getByTestId("scan-kcal")).toHaveText("268");

  // Neu beschreiben: Text bleibt zum Ändern stehen
  await dlg.getByRole("button", { name: "Neu beschreiben" }).click();
  await expect(dlg.getByTestId("voice-text")).toHaveValue(SPOKEN);
  await dlg.getByTestId("voice-text").fill(`${SPOKEN}, dazu ein Kaffee`);
  await dlg.getByRole("button", { name: "Analysieren" }).click();
  await expect(dlg.getByRole("heading", { name: "Ergebnis prüfen" })).toBeVisible({ timeout: 20000 });

  await dlg.getByRole("button", { name: "Eintragen" }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByRole("status").getByText(/2 Lebensmittel eingetragen/)).toBeVisible();
  await expect.poll(async () => (await admin().from("food_logs").select("id").eq("user_id", u.id).is("deleted_at", null)).data?.length, { timeout: 15000 }).toBe(2);
  // Protokoll: zwei Text-Analysen, eine gespeichert; kein Text und kein Ton in der Datenbank
  await expect
    .poll(async () => (await admin().from("meal_scans").select("status, image_count").eq("user_id", u.id).eq("kind", "text").order("created_at")).data, { timeout: 10000 })
    .toEqual([
      { status: "analyzed", image_count: 0 },
      { status: "saved", image_count: 0 },
    ]);
  const row = (await admin().from("meal_scans").select("*").eq("user_id", u.id).limit(1).single()).data;
  expect(JSON.stringify(row)).not.toContain("Scheibe Vollkornbrot");

  await page.getByRole("status").getByRole("button", { name: "Rückgängig" }).click();
  await expect.poll(async () => (await admin().from("food_logs").select("id").eq("user_id", u.id).is("deleted_at", null)).data?.length, { timeout: 15000 }).toBe(0);
});

test("Essen einsprechen: ohne Spracherkennung tippen, kein Essen erkannt @mobile", async ({ page }) => {
  // Kein webkitSpeechRecognition (z. B. Firefox): Hinweis auf Tastatur-Diktat, Textfeld bleibt
  await page.addInitScript(() => {
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });
  const u = await createConfirmedUser("meal-voice-text");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/profile");
  await page.getByText("Freischaltcode einlösen").click();
  await page.getByLabel("Gutscheincode").fill(await newCode());
  await page.getByRole("button", { name: "Einlösen" }).click();
  await expect(page.getByText(/freigeschaltet/)).toBeVisible();

  await page.goto("/nutrition?add=lunch&mode=voice");
  const dlg = page.getByRole("dialog", { name: "Essen einsprechen" });
  await dlg.getByRole("button", { name: "Zustimmen und fortfahren" }).click();
  await expect(dlg.getByText(/Mikrofon deiner Tastatur/)).toBeVisible();
  await expect(dlg.getByRole("button", { name: "Spracheingabe starten" })).toHaveCount(0);

  await dlg.getByTestId("voice-text").fill("wie wird das Wetter morgen");
  await dlg.getByRole("button", { name: "Analysieren" }).click();
  await expect(dlg.getByText(/In der Beschreibung wurde kein Essen erkannt/)).toBeVisible({ timeout: 20000 });
  // Text ändern und erneut versuchen
  await dlg.getByTestId("voice-text").fill("ein Apfel");
  await expect(dlg.getByText(/kein Essen erkannt/)).toHaveCount(0);
  await dlg.getByRole("button", { name: "Analysieren" }).click();
  await expect(dlg.getByRole("heading", { name: "Ergebnis prüfen" })).toBeVisible({ timeout: 20000 });
  // Mahlzeit aus dem Direktlink ist vorausgewählt
  await expect(dlg.getByRole("combobox", { name: "Mahlzeit" })).toHaveValue("lunch");
});
