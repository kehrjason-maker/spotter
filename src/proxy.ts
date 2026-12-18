import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/welcome", "/login", "/signup", "/reset-password", "/auth", "/offline", "/legal", "/share", "/api/telemetry"];

/**
 * Aktualisiert die Supabase-Sitzung und leitet nicht angemeldete Nutzer
 * (optimistisch) zur Anmeldung. Die eigentliche Autorisierung erfolgt
 * serverseitig in jeder Abfrage über RLS.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const isPublic = PUBLIC_PATHS.some((p) => request.nextUrl.pathname === p || request.nextUrl.pathname.startsWith(`${p}/`));

  if (!data?.claims && !isPublic) {
    const to = request.nextUrl.clone();
    to.pathname = "/welcome";
    to.search = "";
    return NextResponse.redirect(to);
  }
  if (data?.claims && (request.nextUrl.pathname === "/login" || request.nextUrl.pathname === "/signup" || request.nextUrl.pathname === "/welcome")) {
    const to = request.nextUrl.clone();
    to.pathname = "/training";
    to.search = "";
    return NextResponse.redirect(to);
  }
  return response;
}

export const config = {
  matcher: ["/((?!catalog/|exercises/|api/version$|_next/static|_next/image|icons/|sw.js|manifest.webmanifest|icon.svg|apple-icon.png|robots.txt).*)"],
};
