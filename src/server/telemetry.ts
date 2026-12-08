import "server-only";
import { APP_VERSION_LABEL } from "@/lib/app-version";
import { createAdminClient } from "@/lib/supabase/server";
import { normalizeArea, scrubMessage } from "@/lib/telemetry/sanitize";

export interface ErrorRecord {
  source: "client" | "server";
  kind: string;
  area: string | null;
  message: string;
  digest?: string | null;
  appVersion?: string | null;
  deviceId?: string | null;
  agent?: string | null;
}

/** Speichert einen bereinigten Fehler in `app_errors` (nur mit Secret Key; ohne Schlüssel nur Server-Log). Wirft nie. */
export async function storeError(rec: ErrorRecord): Promise<boolean> {
  try {
    if (!process.env.SUPABASE_SECRET_KEY) return false;
    const { error } = await createAdminClient()
      .from("app_errors")
      .insert({
        source: rec.source,
        kind: rec.kind,
        area: rec.area,
        message: scrubMessage(rec.message),
        digest: rec.digest ?? null,
        app_version: (rec.appVersion ?? APP_VERSION_LABEL).slice(0, 40),
        device_id: rec.deviceId ?? null,
        agent: rec.agent ?? null,
      });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Serverfehler protokollieren: Vercel-Log (immer) und `app_errors` (wenn eingerichtet).
 * `area` ist ein fachlicher Bereich („signup“, „workout_finalize“), keine Nutzerdaten.
 */
export async function reportServerError(area: string, code: string, message: string): Promise<void> {
  const clean = scrubMessage(message);
  console.error(`[spotter] ${area}: ${code} ${clean}`);
  await storeError({ source: "server", kind: "action_failed", area: normalizeArea(area) ?? area, message: `${code}: ${clean}` });
}
