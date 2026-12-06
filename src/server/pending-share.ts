import "server-only";
import { cookies } from "next/headers";
import { SHARE_TOKEN_RE } from "@/lib/domain/import/links";

/** Geteilter Plan, der nach Registrierung/Anmeldung zum Import bereitsteht (nur das Token, httpOnly). */
export const PENDING_SHARE_COOKIE = "spotter_pending_share";

export async function getPendingShare(): Promise<string | null> {
  const v = (await cookies()).get(PENDING_SHARE_COOKIE)?.value;
  return v && SHARE_TOKEN_RE.test(v) ? v : null;
}
