// Misst Tabwechsel über die untere Navigation: Zeit vom Antippen bis der Inhalt sichtbar ist
// und ob dazwischen ein Ladeplatzhalter („Wird geladen“, aria-busy) zu sehen war.
//
// Aufruf (Server läuft, Messnutzer aus setup-user.spec.ts):
//   node scripts/perf/tab-switch.mjs [label]
// Umgebung:
//   BASE_URL      Standard http://localhost:3000
//   USER_FILE     Standard /tmp/perf-user.json ({ email, password })
//   PROFILE       "mobile" (iPhone-13-Viewport, 4G-Drosselung, CPU ×2) oder "desktop" (ohne Drosselung)
//   LATENCY       Netz-RTT in ms für "mobile" (Standard 150)
//   ROUNDS        Anzahl Runden über alle vier Tabs (Standard 3); Runde 1 = Erstbesuch, danach = bereits besucht
//   CHROME        Pfad zu Chromium (Standard /opt/pw-browsers/chromium)
//   OUT           JSON-Ergebnisdatei (optional)
//
// Hinweis: Das ist Chromium mit iPhone-Viewport und -User-Agent, kein Safari/WebKit.
import { chromium, devices } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PROFILE = process.env.PROFILE ?? "mobile";
const ROUNDS = Number(process.env.ROUNDS ?? 3);
const user = JSON.parse(readFileSync(process.env.USER_FILE ?? "/tmp/perf-user.json", "utf8"));
const label = process.argv[2] ?? "messung";

const TABS = [
  { name: "Training", path: "/training" },
  { name: "Ernährung", path: "/nutrition" },
  { name: "Fortschritt", path: "/progress" },
  { name: "Heute", path: "/today" },
];

const iphone = devices["iPhone 13"];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/opt/pw-browsers/chromium" });
const context = await browser.newContext(
  PROFILE === "mobile"
    ? { viewport: iphone.viewport, userAgent: iphone.userAgent, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: "de-DE", timezoneId: "Europe/Berlin", colorScheme: "dark" }
    : { viewport: { width: 1280, height: 800 }, locale: "de-DE", timezoneId: "Europe/Berlin", colorScheme: "dark" },
);
const page = await context.newPage();

if (PROFILE === "mobile") {
  const cdp = await context.newCDPSession(page);
  // „Fast 4G“ ähnlich Lighthouse: 150 ms RTT, 9 Mbit/s runter, 1,5 Mbit/s hoch; CPU halb so schnell.
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: Number(process.env.LATENCY ?? 150), downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 });
}

// Instrumentierung in der Seite: jedes Bild prüfen, ob der Zielinhalt sichtbar ist.
await page.addInitScript(() => {
  const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const contentReady = () => {
    const busy = [...document.querySelectorAll("main [aria-busy='true']")].some(visible);
    const h1 = [...document.querySelectorAll("main h1")].some(visible);
    // Inhalt statt nur Überschrift: sichtbarer Text der Seite (innerText lässt versteckte Tabs aus).
    const text = [...document.querySelectorAll("main")].map((m) => m.innerText).join("").length;
    return { busy, ready: h1 && !busy && text > 300 };
  };
  window.__measure = (path) => {
    const t0 = performance.now();
    const r = { path, t0, skeleton: false, firstChange: null, ready: null };
    window.__result = r;
    const startUrl = location.pathname;
    const tick = () => {
      if (window.__result !== r) return;
      const onTarget = location.pathname === path;
      const { busy, ready } = contentReady();
      if (onTarget && busy) r.skeleton = true;
      if (onTarget && r.firstChange === null && location.pathname !== startUrl) r.firstChange = performance.now() - t0;
      if (onTarget && ready) {
        r.ready = performance.now() - t0;
        return;
      }
      if (performance.now() - t0 > 15000) return;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
});

const rsc = [];
page.on("requestfinished", async (req) => {
  if (!req.url().includes("_rsc=") && !req.headers()["rsc"]) return;
  const t = req.timing();
  rsc.push({ url: req.url().replace(BASE, "").slice(0, 60), ttfb: Math.round(t.responseStart - t.requestStart), total: Math.round(t.responseEnd), prefetch: req.headers()["next-router-prefetch"] ?? null });
});

await page.goto(`${BASE}/login`);
await page.getByLabel("E-Mail").fill(user.email);
await page.getByLabel("Passwort").fill(user.password);
await page.getByRole("button", { name: "Anmelden" }).click();
await page.waitForURL((u) => !u.pathname.startsWith("/login"));
await page.goto(`${BASE}/today`);
await page.waitForFunction(() => document.querySelector("main h1") && !document.querySelector("main [aria-busy='true']"));
await page.waitForTimeout(1500);

const navSel = PROFILE === "mobile" ? "nav[aria-label='Hauptnavigation'].fixed.bottom-0" : "nav[aria-label='Hauptnavigation'].inset-y-0";
const results = [];
for (let round = 1; round <= ROUNDS; round++) {
  for (const tab of TABS) {
    rsc.length = 0;
    await page.evaluate((p) => window.__measure(p), tab.path);
    await page.locator(navSel).getByRole("link", { name: tab.name, exact: true }).click();
    await page.waitForFunction(() => window.__result && (window.__result.ready !== null || performance.now() - window.__result.t0 > 15000), null, { timeout: 20000 });
    const r = await page.evaluate(() => window.__result);
    await page.waitForTimeout(1200); // Hintergrundaktualisierung und Prefetches abklingen lassen
    const row = { round, tab: tab.name, visit: round === 1 && tab.path !== "/today" ? "erst" : "erneut", readyMs: Math.round(r.ready), skeleton: r.skeleton, rsc: [...rsc] };
    results.push(row);
    console.log(`${label} R${round} ${tab.name.padEnd(11)} ${row.visit.padEnd(6)} sichtbar nach ${String(row.readyMs).padStart(5)} ms  Ladeplatzhalter: ${row.skeleton ? "ja" : "nein"}  RSC: ${rsc.map((x) => `${x.prefetch ? "pf" : "nav"} ttfb ${x.ttfb}/ges ${x.total}`).join(", ")}`);
  }
}

const revisits = results.filter((r) => r.visit === "erneut").map((r) => r.readyMs).sort((a, b) => a - b);
const median = revisits[Math.floor(revisits.length / 2)];
const p90 = revisits[Math.min(revisits.length - 1, Math.floor(revisits.length * 0.9))];
const flashes = results.filter((r) => r.visit === "erneut" && r.skeleton).length;
console.log(`${label} [${PROFILE}] erneut besucht: Median ${median} ms, P90 ${p90} ms, max ${revisits.at(-1)} ms, Ladeplatzhalter ${flashes}/${revisits.length}`);
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ label, profile: PROFILE, base: BASE, results, summary: { median, p90, max: revisits.at(-1), flashes, n: revisits.length } }, null, 2));
await browser.close();
