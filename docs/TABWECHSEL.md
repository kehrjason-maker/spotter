# Tabwechsel ohne „Wird geladen“ (2026-12-08)

Vorgabe von Jason: Bereits besuchte Tabs (Heute, Training, Ernährung, Fortschritt) sind auf iPhone-Safari in unter 200 ms sichtbar, ohne Ladeblitz. Der letzte Stand erscheint sofort und wird im Hintergrund aktualisiert. Nach einem neuen Satz, Essen oder einer Planänderung zeigen die betroffenen Ansichten direkt den neuen Stand.

> **Kein echtes iPhone verfügbar.** Alle Zahlen stammen aus Chromium (Playwright) mit iPhone-13-Viewport und -User-Agent, gedrosseltem Netz und halbierter CPU-Leistung, gegen einen lokalen Produktions-Build mit lokaler Supabase (20 ms Verzögerung je Datenbankanfrage). WebKit ließ sich in der Cloud-Umgebung nicht installieren. Die Messung auf Jasons iPhone steht noch aus.

## Wo die Zeit verloren ging

Gemessen mit `scripts/perf/tab-switch.mjs`: Zeit vom Antippen eines Tabs bis der Inhalt sichtbar ist (Überschrift, kein `aria-busy`-Platzhalter, mehr als 300 Zeichen Text), dazu jede RSC-Anfrage mit Antwortzeit.

1. **Kein Client-Cache für dynamische Seiten.** Alle vier Tabs lesen Nutzerdaten und sind deshalb dynamisch. Next.js 16 hält solche Seiten standardmäßig 0 Sekunden im Browser (`staleTimes.dynamic = 0`). Jeder Wechsel, auch zurück zu einem gerade besuchten Tab, holte die Seite neu vom Server.
2. **Der Platzhalter war Teil der vorgeladenen App Shell.** Die Tab-Leiste lädt nur die „App Shell“ vor, und darin stand für den Inhalt der `PageSkeleton` („Wird geladen“). Er erschien also bei jedem Wechsel sofort.
3. **Mindestanzeigedauer des Platzhalters.** Sobald React einen Suspense-Platzhalter gezeigt hat, blendet es den echten Inhalt frühestens nach rund 300 ms ein. Lokal war die Serverantwort nach 80–150 ms vollständig, sichtbar wurde der Inhalt trotzdem erst nach ~360 ms. In der Live-Umgebung kommen Netzlaufzeit und Serverzeit dazu (Jasons Desktop-Test: 0,4–0,9 s).

## Lösung

- **Tab-Inhalte mit `"use cache: private"`** (`TAB_CACHE` in `src/lib/tab-cache.ts`, `stale` 5 Minuten). Private Caches liegen nie auf dem Server, nur pro Anfrage und im Browser des Nutzers. Ab 5 Minuten `stale` gehört der Inhalt zur App Shell, die die Tab-Leiste ohnehin vorlädt. Ein Tab ist dadurch schon vor dem ersten Antippen da, ein bereits besuchter sowieso.
- **Inhalt unabhängig von der URL.** Was in die App Shell soll, darf keine URL-Parameter lesen. Deshalb:
  - Heute: `?welcome=1` wertet `WhenParam` im Browser aus.
  - Training: Bestätigungen nach Planänderungen (`?updated=…`) zeigt `UpdatedNotice` im Browser.
  - Ernährung: Schnellaktionen (`?add=…&mode=…`) liest `DiaryDayFromUrl` im Browser; ein anderer Tag (`?date=`) und beim Fortschritt eine andere Woche oder ein Zeitraum (`?woche=`, `?zeitraum=`) laufen über `UrlVariant`: Standardansicht aus dem Cache, die URL-Variante nur bei gesetzten Parametern.
- **`staleTimes.dynamic = 300`** in `next.config.ts` für übrige dynamische Seiten.
- **Hintergrund-Aktualisierung** (`FreshOnReturn`, `src/components/layout/fresh-on-return.tsx`): Wird ein Tab wieder sichtbar (Tabwechsel oder App kommt aus dem Hintergrund) und ist sein Stand älter als 60 Sekunden, lädt er per `router.refresh()` in einer Transition neu. Der sichtbare Inhalt bleibt stehen, bis der neue da ist. Alter = Zeit seit Erzeugung auf dem Server, bei unplausibler Geräteuhr Zeit seit dem ersten Anzeigen (`standAge`, Unit-Tests).
- **Änderungen sind sofort sichtbar.** Jede ändernde Server Action ruft `revalidatePath` auf (Satz/Training über `syncWorkout` beim Abschluss, Essen über `syncDiary`, Gewicht, Plan, Zeitplan). Das leert den Cache im Browser, die Tab-Leiste lädt alle Tabs mit dem neuen Stand nach. Abgedeckt durch `e2e/tab-freshness.spec.ts`: Gewicht auf Heute → Fortschritt, Essen auf Ernährung → Heute, gespeichertes Training → Heute und Training, jeweils ohne Wartezeit geprüft.

## Messungen

Je Profil 3 Runden über alle vier Tabs. „Erneut besucht“ = 9 Wechsel zu Tabs, die schon einmal offen waren.

| Profil | Vorher Median / P90 | Nachher Median / P90 | Platzhalter vorher → nachher |
|---|---|---|---|
| Desktop, ungedrosselt | 360 / 371 ms | 63 / 74 ms | 9/9 → 0/9 |
| Mobil-Emulation (iPhone-13-Viewport, 150 ms RTT, 9 Mbit/s, CPU ×2) | 375 / 383 ms | 70 / 88 ms | 9/9 → 0/9 |
| Mobil-Emulation mit 400 ms RTT | 472 / 483 ms | 75 / 80 ms | 9/9 → 0/9 |

Erstbesuch nach dem App-Start (Tab vorgeladen, noch nie geöffnet):

| Profil | Vorher | Nachher |
|---|---|---|
| Desktop | 363–384 ms, immer Platzhalter | 74–82 ms, kein Platzhalter |
| Mobil-Emulation | 247–404 ms, immer Platzhalter | 83–143 ms, kein Platzhalter |
| Mobil, 400 ms RTT | 494–635 ms, immer Platzhalter | 77–146 ms, kein Platzhalter |

Nachher ist die Zeit unabhängig von Netz und Server, weil der Inhalt bereits im Browser liegt. Die verbleibenden 60–90 ms sind das Rendern im Browser (inklusive halbierter CPU in der Mobil-Emulation).

Hintergrund-Aktualisierung (einmalige Prüfung): Gewicht direkt in der Datenbank geändert („anderes Gerät“), 62 s gewartet, zu Fortschritt gewechselt: alter Stand nach 65 ms sichtbar, neuer Wert nach 388 ms, kein Platzhalter.

### Serverlast

Gezählt über den Verzögerungs-Proxy (Supabase-Anfragen), Messnutzer mit 12 Wochen Verlauf:

| | Vorher | Nachher |
|---|---|---|
| App-Start auf „Heute“ (inkl. Vorladen) | 16 | 55 |
| 3 Runden über alle Tabs (12 Wechsel) | 162 | 23 |

Der Start kostet mehr, weil alle Tabs mit Inhalt vorgeladen werden; danach fallen Tabwechsel fast ganz weg. Nach jeder Änderung und bei der Hintergrund-Aktualisierung werden die Tabs erneut vorgeladen (je Tab eine Serverabfrage).

Rohdaten: `/mnt/project-files/reports/tabwechsel/` (JSON je Profil, `zusammenfassung.txt`). Wiederholen: Build mit `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54331`, `node scripts/perf/delay-proxy.mjs`, Messnutzer per `scripts/perf/setup-user.spec.ts` (HISTORY=1), dann `PROFILE=mobile node scripts/perf/tab-switch.mjs`.

## Tests

- Typecheck, Lint, 535 Unit-Tests (neu: `src/lib/tab-cache.test.ts`), 58 Integrationstests grün.
- E2E (Handy, kleines Handy, Desktop): 125 grün inklusive neuem `e2e/tab-freshness.spec.ts` und Foto-Erfassung mit Mock. 2 rot: „Adaptives Kalorienziel: ohne genug Daten nur Begründung“ (Handy, kleines Handy) scheitert auf `main` (ae4696e) genauso und hängt nicht mit dieser Änderung zusammen.
- Mehrere Trainings-Tests suchten nur „… starten“; an Tagen ohne geplante Einheit heißt der Knopf „… vorziehen“ (z. B. dienstags bei Mo/Mi/Fr). Sie akzeptieren jetzt „starten“, „nachholen“ und „vorziehen“; auf `main` scheiterten sie heute aus diesem Grund.
- An- und Abmelden verwerfen die zwischengespeicherten Tabs im Browser (`revalidatePath` in `signIn`/`signOut`), Kontowechsel-Test grün.

## Grenzen und offene Punkte

- **iPhone-Safari nicht gemessen.** Safari hat keinen anderen Weg durch diesen Code (gleicher Router, gleicher Cache), die Zeit hängt nach der Änderung nur noch am Rendern im Browser. Bitte auf dem iPhone prüfen: zwei Tabs öffnen, hin- und herwechseln, es darf kein grauer Platzhalter mehr erscheinen.
- Ein vom Browser verworfener Cache (z. B. nach langem Hintergrund, Neuladen der App) lädt wie bisher einmal mit Platzhalter.
- Daten, die sich auf einem anderen Gerät ändern, erscheinen beim nächsten Zurückkehren nach spätestens 60 s im Hintergrund, nicht sofort.
- Wechselt man direkt nach einer Änderung in einen Tab, bevor das Nachladen fertig ist, erscheint dort einmal der Platzhalter mit dem neuen Stand (nie ein veralteter Stand).
