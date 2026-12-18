import { createClient } from "@supabase/supabase-js";
import type { Page } from "@playwright/test";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const secret = process.env.SUPABASE_SECRET_KEY;

export function admin() {
  if (!secret) throw new Error("SUPABASE_SECRET_KEY für E2E-Tests setzen");
  return createClient(url, secret, { auth: { persistSession: false } });
}

/**
 * Legt einen bestätigten Testnutzer an (E-Mail-Bestätigung wird im Signup-Test separat geprüft).
 * beta_bypass: Testkonten zählen nicht zur Beta-Höchstzahl und brauchen keinen Einladungscode (Migration 0020).
 */
export async function createConfirmedUser(prefix = "e2e") {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const password = "Sicher-Passwort-123";
  const { data, error } = await admin().auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { beta_bypass: true } });
  if (error) throw error;
  return { email, password, id: data.user!.id };
}

export async function login(page: Page, email: string, password: string, { expectSuccess = true } = {}) {
  await page.goto("/login");
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  if (expectSuccess) await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

export async function next(page: Page) {
  await page.getByRole("button", { name: "Weiter" }).click();
}

/** Schnelles Onboarding (Einsteiger, Standardwerte) für Tests, die einen Plan brauchen. */
export async function onboard(page: Page) {
  const { expect } = await import("@playwright/test");
  await page.getByRole("radio", { name: /Muskelaufbau/ }).click();
  await next(page);
  await page.getByLabel("Wie sollen wir dich nennen?").fill("Test");
  await page.getByLabel("Geburtsjahr").fill("1992");
  await page.getByLabel("Größe (cm)").fill("178");
  await page.getByLabel("Gewicht (kg)").fill("78");
  await next(page);
  await page.getByRole("radio", { name: /Überwiegend sitzend/ }).click();
  await next(page);
  await page.getByRole("radio", { name: /Einsteiger/ }).click();
  await next(page);
  await next(page);
  await next(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Plan erstellen" }).click();
  await expect(page).toHaveURL(/\/training/, { timeout: 15000 });
}
