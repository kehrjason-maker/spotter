/*
 * Spotter Service Worker
 * - Navigationen: Network-first (immer aktuelle App), Fallback auf Cache bzw. Offline-Seite.
 * - /_next/static: Cache-first (Dateinamen enthalten Hashes, daher unveränderlich).
 * - /exercises/<Version>/: Übungsbilder, Cache-first (neue Bilder bekommen eine neue Version im Pfad).
 * - Supabase/API/Auth-Anfragen werden NIE gecacht.
 * - /workout enthält keine Nutzerdaten (alles liegt lokal) und wird für den Offline-Betrieb gecacht.
 * - Der statische Cache ist begrenzt (älteste Einträge zuerst entfernt), damit alte Build-Dateien nach vielen Updates nicht unbegrenzt Speicher belegen.
 * - Updates: Neuer Worker wartet, bis der Nutzer "Aktualisieren" wählt (kein Leerbildschirm mitten in der Nutzung).
 */
const VERSION = "v5";
const STATIC_MAX_ENTRIES = 450;
const STATIC_CACHE = `spotter-static-${VERSION}`;
const PAGE_CACHE = `spotter-pages-${VERSION}`;
const OFFLINE_URL = "/offline";
const OFFLINE_PAGES = ["/workout"];
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/mark.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => (k.startsWith("spotter-static-") || k.startsWith("spotter-pages-")) && ![STATIC_CACHE, PAGE_CACHE].includes(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

/** Entfernt die ältesten Einträge (Cache-Schlüssel sind in Einfügereihenfolge), vorab gecachte Dateien bleiben. */
async function trim(cache, max) {
  const keys = await cache.keys();
  const removable = keys.filter((k) => !PRECACHE.includes(new URL(k.url).pathname));
  const excess = keys.length - max;
  for (const k of removable.slice(0, Math.max(0, excess))) await cache.delete(k);
}

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase & Drittanbieter nie anfassen
  if (url.pathname.startsWith("/auth/") || url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/exercises/")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && (!url.pathname.startsWith("/exercises/") || res.headers.get("content-type")?.startsWith("image/"))) cache.put(req, res.clone()).then(() => trim(cache, STATIC_MAX_ENTRIES));
        return res;
      }),
    );
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          // Personalisierte HTML-Antworten werden nicht gecacht, damit nach Abmeldung keine Daten im Cache verbleiben.
          // Ausnahme: datenfreie Seiten wie /workout (nur bei echter 200-Antwort, nie eine Umleitung).
          if (OFFLINE_PAGES.includes(url.pathname) && res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(PAGE_CACHE).then((c) => c.put(url.pathname, copy));
          }
          return res;
        } catch {
          if (OFFLINE_PAGES.includes(url.pathname)) {
            const page = await caches.match(url.pathname);
            if (page) return page;
          }
          const offline = await caches.match(OFFLINE_URL);
          return offline ?? new Response("Offline", { status: 503 });
        }
      })(),
    );
  }
});
