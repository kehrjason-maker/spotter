import { NextResponse, type NextRequest } from "next/server";
import { SHARE_TOKEN_RE } from "@/lib/domain/import/links";
import { createClient } from "@/lib/supabase/server";
import { PENDING_SHARE_COOKIE } from "@/server/pending-share";

/**
 * „Importieren“ auf der öffentlichen Planseite. Angemeldet: direkt zur Importvorschau.
 * Ohne Konto: Token wird (nur) als httpOnly-Cookie gemerkt, damit der Plan nach
 * Registrierung bzw. Anmeldung weiterhin zum Import bereitsteht.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/share/plan/[token]/import">) {
  const { token } = await ctx.params;
  const to = request.nextUrl.clone();
  to.search = "";
  if (!SHARE_TOKEN_RE.test(token)) {
    to.pathname = "/welcome";
    return NextResponse.redirect(to);
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.sub) {
    to.pathname = "/training/import";
    to.searchParams.set("share", token);
    return NextResponse.redirect(to);
  }
  to.pathname = request.nextUrl.searchParams.get("login") === "1" ? "/login" : "/signup";
  const res = NextResponse.redirect(to);
  res.cookies.set(PENDING_SHARE_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", maxAge: 60 * 60 * 24 * 14, path: "/" });
  return res;
}
