import type { NextConfig } from "next";
import pkg from "./package.json" with { type: "json" };

const isDev = process.env.NODE_ENV !== "production";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

/**
 * Content Security Policy.
 * 'unsafe-inline' für Skripte ist nötig für das Theme-Skript und Next-Inline-Skripte;
 * Härtung mit Nonces ist in Phase 6 vorgesehen (siehe docs/SECURITY.md).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${supabaseUrl}${isDev ? " ws:" : ""}`.trim(),
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Version für Feedback, Fehlerberichte und Profil (src/lib/app-version.ts)
  env: {
    NEXT_PUBLIC_RELEASE_ID: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || pkg.version,
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_APP_BUILD: (process.env.VERCEL_GIT_COMMIT_SHA ?? "lokal").slice(0, 7),
  },
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Bereits besuchte (dynamische) Seiten 5 Minuten im Client-Cache halten: Tabwechsel zeigen sofort
    // den letzten Stand statt „Wird geladen“. Aktualisiert wird im Hintergrund (FreshOnReturn);
    // Server Actions mit revalidatePath leeren den Cache nach jeder Änderung.
    staleTimes: { dynamic: 300 },
    // Verbindungsabbruch (Studio ohne Netz): Navigationen und Server Actions warten auf die Verbindung
    // und laufen dann weiter, statt auf eine Fehlerseite zu fallen. Vorgeladene Seiten öffnen offline.
    useOffline: true,
  },
  poweredByHeader: false,
  async redirects() {
    return [
      // „Heute“ ist kein eigener Tab mehr; Startseite ist „Training“ (alte Links, PWA-Start, Lesezeichen).
      // Läuft vor proxy.ts: ohne Anmeldung geht es von /training wie gewohnt einmal zu /welcome.
      { source: "/today", destination: "/training", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      {
        // Übungsbilder liegen unter versionierten Pfaden (/exercises/v1/…) und ändern sich dort nie.
        source: "/exercises/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
