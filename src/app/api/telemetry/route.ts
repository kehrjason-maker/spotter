import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { coarseAgent, TELEMETRY_KINDS } from "@/lib/telemetry/sanitize";
import { storeError } from "@/server/telemetry";

const schema = z.object({
  kind: z.enum(TELEMETRY_KINDS),
  message: z.string().max(300),
  area: z.string().max(120).nullable(),
  digest: z.string().max(60).nullable(),
  appVersion: z.string().max(40),
  deviceId: z.uuid().nullable(),
});

const PER_DEVICE_PER_HOUR = 60;

/** Fehlerberichte aus dem Browser (src/lib/telemetry/client.ts). Antwortet immer 204, damit nichts nachgeladen oder wiederholt wird. */
export async function POST(request: NextRequest) {
  const done = new NextResponse(null, { status: 204 });
  if (!process.env.SUPABASE_SECRET_KEY) return done;
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 4000) return done;
  let parsed;
  try {
    parsed = schema.safeParse(JSON.parse(await request.text()));
  } catch {
    return done;
  }
  if (!parsed.success) return done;
  const d = parsed.data;
  // Missbrauchsschutz je Gerät (ohne Geräte-ID: nur der Inhalt wird gespeichert, keine IP).
  if (d.deviceId) {
    const { count } = await createAdminClient()
      .from("app_errors")
      .select("id", { count: "exact", head: true })
      .eq("device_id", d.deviceId)
      .gt("created_at", new Date(Date.now() - 3600_000).toISOString());
    if ((count ?? 0) >= PER_DEVICE_PER_HOUR) return done;
  }
  await storeError({
    source: "client",
    kind: d.kind,
    area: d.area,
    message: d.message,
    digest: d.digest,
    appVersion: d.appVersion,
    deviceId: d.deviceId,
    agent: coarseAgent(request.headers.get("user-agent")),
  });
  return done;
}
