# Premium-UX, Performance und Bedienbarkeit – Audit und Fortschritt

Stand: 2026-12-07, Branch `premium-ux-1`. Auftrag: Jasons Spezifikation „Premium UX, Performance und Benutzerfreundlichkeit perfektionieren“ (2026-12-06).

## Messbedingungen

- **Labor (lokal):** Produktions-Build (`pnpm build && pnpm start`) gegen lokales Supabase. Lighthouse 13.7, Mobil-Standardprofil, je Seite 3 Läufe, Median. Angemeldeter Messnutzer mit frischem Plan, ohne Verlauf. Skripte: `scripts/perf/` (`setup-user.spec.ts`, `lighthouse.sh`, `summarize.mjs`).
  - `THROTTLE=simulate` (Standard, „Lantern“-Simulation) und `THROTTLE=devtools` (echte Drosselung: Slow 4G, 4× CPU).
  - Die lokale Datenbank hat keine Netzlatenz. Serverzeiten der Live-App sind deshalb gesondert gemessen.
- **Live-App (Feldnähe, keine echten Nutzerdaten):** Abrufe der Seiten im eingebauten Browser auf Jasons Rechner (angemeldet, 4 Abrufe je Seite). Erfasst wurden die Zeit bis zum ersten Byte und bis zum vollständigen Stream.
  - Es gibt **keine** Real-User-Messung (RUM), weil Spotter keine Telemetrie hat. Alle Werte hier sind Labor- bzw. Einzelmessungen.

## Ausgangswerte (vorher)

Lighthouse, simuliert (Median aus 3 Läufen):

| Seite | Score | LCP | TBT | CLS | JS |
|---|---|---|---|---|---|
| /today | 97 | 0,91 s | 189 ms | 0 | 247 KB |
| /training | 86 | 3,63 s | 236 ms | 0 | 247 KB |
| /nutrition | 88 | 3,62 s | 154 ms | 0 | 265 KB |
| /progress | 97 | 0,77 s | 205 ms | 0 | 373 KB |
| /training/history | 100 | 0,76 s | 83 ms | 0 | 240 KB |
| /coach, /profile, /login, /welcome | 98 | 0,76–0,77 s | 155–175 ms | 0 | 152–245 KB |

Lighthouse mit echter Drosselung (devtools), alter Stand:

| Seite | LCP | TBT | JS |
|---|---|---|---|
| /today | 1,53 s | 259 ms | 247 KB |
| /training | 1,58 s | 278 ms | 247 KB |
| /nutrition | 1,56 s | 260 ms | 265 KB |
| /progress | 1,53 s | 273 ms | 373 KB |

Live-App (2026-12-06, 23:00 MEZ): Erstes Byte 50–110 ms (statische Hülle aus dem Vercel-Cache, Frankfurt). Bis zum vollständigen Stream:

| Seite | Vollständiger Stream |
|---|---|
| /today | 670–1050 ms |
| /training | 830–1170 ms |
| /nutrition | 440–690 ms |
| /progress | 410–790 ms |
| /training/history | 290–570 ms |

Einordnung: Der simulierte LCP von 3,6 s war ein Artefakt der Simulation. Sie ordnet nachgestreamte Inhalte erst nach dem JavaScript ein. Mit echter Drosselung lagen alle Hauptseiten schon vorher bei etwa 1,55 s. Der größere Hebel in der Live-App ist die Serverzeit für die Daten (siehe P1).

## Priorisierte Schwachstellen (Auswirkung auf Nutzer)

| # | Bereich | Problem | Status |
|---|---|---|---|
| P0 | Fortschritt | Gewichtsfeld auf dem Handy auf ca. 60 px gestaucht, „Speichern“ ragt aus der Karte. Ursache: Klassen-Konflikt, `cn()` ohne tailwind-merge | ✅ behoben (Layout, `cn()` mit tailwind-merge) |
| P0 | Heute | Verpasste Einheit nur über „ansehen →“ → Trainingsseite → Starten erreichbar (3 Interaktionen) | ✅ „… nachholen“ direkt auf Heute (1 Interaktion) |
| P0 | Ernährung | Nach jedem Lebensmittel schließt sich das Blatt; mehrere Lebensmittel = jedes Mal neu öffnen | ✅ Blatt bleibt offen, Rückmeldung „✓ Banane eingetragen · 105 kcal“ und „Fertig“. Mehrere Barcodes nacheinander scannbar |
| P1 | Live-Server | Funktionsregion von Vercel nicht auf Frankfurt gesetzt (Datenbank in Frankfurt). Jeder Datenbankabruf geht dann über den Atlantik | ✅ `vercel.json` → `fra1`. Wirkung erst nach dem Deploy messbar |
| P1 | Seitenkopf | Überschrift von Training/Ernährung/Fortschritt erst mit den Daten sichtbar (ganze Seite im Ladezustand) | ✅ Kopf statisch sofort sichtbar, nur Inhalt lädt |
| P1 | Fortschritt | Diagrammbibliothek (recharts) im Startpaket, auch ohne Diagramm | ✅ wird erst bei Bedarf geladen (−119 KB JS auf /progress) |
| P1 | Training | Seite beginnt mit Begründungstext, 2 Warnkästen und 5 Buttons; die nächste Einheit steht erst darunter | ✅ Woche mit Start zuerst, Begründung eingeklappt („Warum dieser Plan?“) |
| P1 | Ernährung | Leere Mahlzeiten als große Karten (4 × ca. 120 px) | ✅ kompakte Zeile mit „+ Hinzufügen“ |
| P2 | Suche | Treffer zeigen nur kcal | ✅ zusätzlich Protein je 100 g |
| P2 | Training | Abschluss eines Satzes nur farblich bestätigt | ✅ kurze Vibration und Animation, abgeschaltet bei „Bewegung reduzieren“ |
| P2 | Dialoge | Bottom Sheets erscheinen ohne Übergang | ✅ dezenter Einschub (160 ms), abgeschaltet bei „Bewegung reduzieren“ |
| P1 | Coach | Navigationspunkt „Coach“ führt zu „Noch nicht verfügbar“. Der KI-Coach (Phase 4) und Wochenberichte existieren noch nicht | ✅ Jasons Entscheidung: Tab entfernt (4 Tabs). Die Seite ist über Profil → KI-Coach erreichbar |
| P2 | Heute | „Essen eintragen“ bricht auf kleinen Handys um | ✅ |
| P2 | Training | Erstes Training einer Übung: keine Vorbelegung (es gibt keine früheren Werte). Abschluss braucht Eingabe | bewusst so: keine erfundenen Werte |
| P2 | Navigation | Beim Laden werden alle Hauptseiten vorab geladen (5 RSC-Abrufe) | bewusst so: macht den Seitenwechsel sofortig |

## Interaktionen (vorher → nachher)

| Ablauf | Vorher | Nachher |
|---|---|---|
| Geplantes Training heute starten (Heute) | 1 | 1 |
| Verpasstes Training nachholen (Heute) | 3 | 1 |
| Vorbereiteten Satz abschließen (mit Vorwerten) | 1 | 1 |
| 3 Lebensmittel hintereinander erfassen (Suche, Tipps ohne Tippen des Suchbegriffs) | 3 × (öffnen, wählen, hinzufügen) = 9 | öffnen + 3 × (wählen, hinzufügen) + Fertig = 8. Kein Neuöffnen, Rückmeldung mit kcal-Summe |
| Mehrere Produkte scannen | je Produkt Blatt öffnen + „Scannen“ wählen | Kamera startet nach jedem Hinzufügen erneut |
| Gewicht mit Datum eintragen (Fortschritt) | Feld kaum nutzbar | 2 Eingaben + Speichern |

## Ergebnisse nach Iteration 1+2

Lighthouse, simuliert (neuer Messnutzer, gleiche Bedingungen):

| Seite | Score | LCP | TBT | JS |
|---|---|---|---|---|
| /today | 99 | 0,91 s | 102 ms | 257 KB |
| /training | 87 | 3,93 s* | 105 ms | 257 KB |
| /nutrition | 100 | 0,76 s | 83 ms | 275 KB |
| /progress | 100 | 0,76 s | 79 ms | 254 KB |

\* Simulationsartefakt bei nachgestreamtem Inhalt (siehe Einordnung). Mit echter Drosselung:

| Seite | LCP vorher | LCP nachher | JS vorher | JS nachher |
|---|---|---|---|---|
| /today | 1,53 s | 1,54 s | 247 KB | 257 KB |
| /training | 1,58 s | 1,60 s | 247 KB | 257 KB |
| /nutrition | 1,56 s | 1,56 s | 265 KB | 275 KB |
| /progress | 1,53 s | 1,54 s | 373 KB | 254 KB |

Ehrlich eingeordnet:
- Der LCP lag im Labor schon unter dem Ziel von 2,5 s und hat sich nicht messbar verändert.
- Die gemeinsamen +10 KB stammen aus tailwind-merge und den 61 Grundnahrungsmitteln.
- Der größte erwartete Gewinn für die Live-App ist die Serverregion Frankfurt. Den kann ich erst nach dem Deploy messen.
- INP lässt sich mit Lighthouse-Navigation nicht messen. TBT (Ersatzgröße) liegt jetzt bei 79–105 ms statt 83–236 ms.

## Tests

Typecheck, Lint, Unit 328/328, Integration 43/43, E2E 68/68 (Pixel 7, iPhone SE, Desktop), Production Build.

Neu bzw. angepasst:
- Mehrfach-Erfassung (Banane + Apfel, dann „Fertig“).
- Bestehende Ernährungs-Tests schließen das Blatt jetzt mit „Fertig“.

## Live-Nachmessung nach dem Umzug der Serverregion (2026-12-07, ca. 00:55 MEZ)

Gleiches Verfahren wie bei den Ausgangswerten: angemeldet, 4 Abrufe je Seite im eingebauten Browser auf Jasons Rechner. Die Werte sind die Zeit bis zum vollständigen Stream, Median der 4 Abrufe.

| Seite | Vorher (Median, Spanne) | Nachher (Median, Spanne) | Veränderung |
|---|---|---|---|
| /today | 749 ms (673–1049) | 561 ms (234–941) | −25 % |
| /training | 900 ms (828–1173) | 305 ms (225–669) | −66 % |
| /nutrition | 490 ms (441–692) | 136 ms (123–363) | −72 % |
| /progress | 482 ms (412–788) | 148 ms (121–292) | −69 % |
| /training/history | 364 ms (294–569) | 94 ms (92–251) | −74 % |

Der erste Abruf je Seite ist jeweils der langsamste (Kaltstart der Funktion). /today streut stark: Die Seite lädt die meisten Daten und baut zusätzlich die Trainingsvorlage. Es sind Einzelmessungen von einem Gerät und Netz, keine Nutzerdaten.

## Iteration 3a (live)

- Löschen eines Tagebucheintrags ohne Rückfrage, dafür 6 Sekunden „Rückgängig“. Wiederherstellen läuft über die normale Synchronisierung; E2E prüft das auch nach dem Neuladen.
- „Häufig verwendet“ statt „Zuletzt verwendet“: Sortierung nach Häufigkeit (letzte 200 Einträge), bei Gleichstand die zuletzt verwendeten. Erneutes Eintragen übernimmt die zuletzt gewählte Portion.
- Hinweis auf eine neue App-Version erscheint nicht während eines Trainings (verdeckt keine Bedienelemente). Das Update startet weiterhin nur auf Knopfdruck.
- Coach-Tab aus der Hauptnavigation entfernt.
- Tests: Unit 328, Integration 43, E2E 70 (neu: Rückgängig, Coach über das Profil).

## Iteration 3b (live)

- Bildschirmtastatur im Training: `interactive-widget=resizes-content` im Viewport (Android Chrome verkleinert das Layout statt es zu überlagern). Zusätzlich `scroll-padding` oben (Kopfzeile) und unten (Pausen-/Abschlussleiste) auf der Trainingsseite, damit ein fokussiertes Eingabefeld beim Weiterspringen nicht unter einer fixen Leiste landet. Auf iOS greift nur das `scroll-padding`; auf einem echten Gerät noch nicht geprüft.
- Tests: Unit 328, E2E 70 (mobile, kleines Telefon, Desktop) grün, Build ok.

## Bewusst verschoben

- Typografie-/Abstandsskala und Light/Dark-Kontrastprüfung über alle Seiten: wird Teil des Gesamt-Audits (Design), weil dort ohnehin alle Seiten durchgegangen werden.
- Safe Areas im Standalone-Modus auf iOS: braucht ein echtes Gerät.

## Runde 2 (2026-12-07): Nachmessung mit realistischem Verlauf

Auftrag: zweite Fassung von Jasons Spezifikation („Update für Performance und UX“). Auf den Stand nach „Training First“ und dem Import-Fix (1440dc3) aufgebaut; bereits Erledigtes (siehe oben) nicht wiederholt.

### Messbedingungen (neu)

- **Messnutzer mit Verlauf:** `HISTORY=1` in `scripts/perf/setup-user.spec.ts` legt 12 Wochen an: 36 abgeschlossene Einheiten (5 Übungen × 3 Sätze), 84 Wiegungen, 84 Tage Ernährung. Die erste Runde hatte nur ein leeres Konto gemessen; damit fielen Probleme mit wachsenden Daten nicht auf.
- **Datenbank-Latenz:** `scripts/perf/delay-proxy.mjs` verzögert jede Supabase-Anfrage um 20 ms und protokolliert sie. `scripts/perf/server-waves.sh` misst je Seite die Serverzeit (Median aus 5 Abrufen), die Zahl der Anfragen und die Zahl der „Wellen“ (nacheinander statt parallel laufende Abfragen). Vorher- und Nachher-Stand laufen gleichzeitig als getrennte Builds (gleiche Daten, gleicher Nutzer).
- **Lighthouse:** wie oben, echte Drosselung (`THROTTLE=devtools`, Slow 4G, 4× CPU), Median aus 3 Läufen.
- **Live-App:** diesmal nicht gemessen. Jasons Rechner (eingebauter Browser) war während der Arbeit nicht erreichbar, und die Cloud-Umgebung erreicht `*.vercel.app` nicht. Es gibt weiterhin keine Nutzerdaten (RUM); alle Werte sind Labormessungen.

### Befunde (priorisiert nach Auswirkung)

| # | Bereich | Befund | Status |
|---|---|---|---|
| P1 | Fortschritt | Mit 12 Wochen Daten blockierte das Gewichtsdiagramm (recharts) den Hauptthread beim Öffnen ca. 0,85 s am Stück (Lighthouse-Blockierzeit 1,3 s, Score 74). Antippen in dieser Zeit reagiert nicht | ✅ eigenes schlankes SVG-Diagramm, recharts entfernt (auch im Übungsverlauf) |
| P1 | Alle Seiten | Das Profil (nur für die Zeitzone nötig) wurde vor allen anderen Abfragen geladen; Ernährung lud danach noch Abo und Kalorien-Verlauf nacheinander (4 Wellen), Fortschritt Ziele → Übungen → Verlauf | ✅ unabhängige Abfragen starten sofort, gleiche Abfragen werden je Anfrage nur einmal geladen |
| P1 | Startpaket | Der komplette Supabase-Client (ca. 70 KB komprimiert) und zod (ca. 32 KB) lagen im Startpaket jeder App-Seite, nur um im Hintergrund das Konto zuzuordnen | ✅ werden nach dem ersten Bild nachgeladen |
| P1 | Gewicht | Speichern zeigte „…“ bis Server und komplette Seite neu geladen waren; Löschen in der Liste ohne Rückfrage und ohne Rückgängig (Datenverlust durch Fehltipp) | ✅ Wert erscheint sofort (optimistisch, springt bei Fehler zurück); Löschen sofort sichtbar, 6 s „Rückgängig“ |
| P2 | Fortschritt | Bis zu 30 Gewichtseinträge untereinander (sehr lange Seite) | ✅ 7 neueste, „Ältere anzeigen“ |
| P2 | Training | Alle Trainingstage mit allen Übungen ausgeklappt (Seite ca. 4.200 px auf dem iPhone SE), Planverwaltung mit 5 Knöpfen vor den Trainingstagen | ✅ nur die nächste Einheit offen, übrige Tage einklappbar; Planverwaltung nach den Tagen (Seite ca. 3.200 px) |
| P2 | Ernährung | „Wie gestern (1)“ brach auf 320 px in drei Zeilen um | ✅ eine Zeile, Anzahl erst ab 380 px Breite (Screenreader nennt sie immer) |
| P2 | Fortschritt | Kraftübersicht: Übungsnamen abgeschnitten, vierzeilige Metadaten | ✅ kürzere Metadaten, Wert ohne „1RM ≈“-Präfix, darunter „1RM geschätzt“ |
| P2 | Training | Training starten: Trainingsansicht wurde erst beim Tippen abgerufen | ✅ wird vorab geladen |
| P3 | Training | „Offenen Satz entfernen“ als langer Text neben „+ Satz“ in jeder Übung; Touch-Ziele 36 px | ✅ „− Satz“ (Name für Screenreader unverändert), 40 px |
| P3 | Design | Rückgängig-Hinweis an zwei Stellen unterschiedlich gebaut | ✅ gemeinsame Komponente `UndoToast` mit kurzem Einblenden (bei „Bewegung reduzieren“ aus) |

Bewusst nicht geändert:
- **KI-Coach:** existiert weiterhin nicht (Profil → KI-Coach zeigt „in Vorbereitung“). Streaming, Abbruch und Verlauf lassen sich erst mit einem Anbieter umsetzen; das braucht Jasons Entscheidung zu Anbieter und Kosten.
- **Lebensmittelsuche:** Suche beim Tippen läuft bereits verzögert (Debounce) mit Verwerfen veralteter Antworten; Open Food Facts nur auf Knopfdruck (deren Limit: 10 Suchen pro Minute).
- **Workout:** Offline-Erfassung, Wiederherstellung nach Neustart und 1-Tipp-Abschluss sind vorhanden und durch E2E abgedeckt (`workout.spec.ts`, `reliability.spec.ts`).

### Ergebnisse vorher → nachher

Serverzeit mit 20 ms je Datenbankanfrage (Median aus 5 Abrufen, gleicher Nutzer mit Verlauf):

| Seite | Vorher | Nachher | Wellen vorher → nachher |
|---|---|---|---|
| /today | 119 ms | 113 ms | 3 → 2 |
| /training | 141 ms | 123 ms | 4 → 3 |
| /nutrition | 113 ms | 73 ms | 4 → 2 |
| /progress | 144 ms | 126 ms | 3 → 2 |
| /training/history | 37 ms | 37 ms | 1 → 1 |

Jede eingesparte Welle spart in der Live-App eine Datenbank-Rundreise (Größenordnung 10–30 ms in Frankfurt). Das ist nicht live nachgemessen.

Lighthouse, echte Drosselung (Median aus 3 Läufen, Nutzer mit Verlauf):

| Seite | Score | LCP | Blockierzeit (TBT) | CLS |
|---|---|---|---|---|
| /progress | 74 → 91 | 1,63 → 1,59 s | 1.304 → 343 ms | 0 → 0 |
| /today | 91 → 92 | 1,55 → 1,57 s | 345 → 329 ms | 0 → 0 |
| /training | 93 → 92 | 1,63 → 1,60 s | 296 → 314 ms | 0 → 0 |
| /nutrition | 93 → 93 | 1,57 → 1,55 s | 302 → 317 ms | 0 → 0 |
| /training/history | 93 → 91 | 1,57 → 1,56 s | 284 → 369 ms | 0 → 0 |
| /login | 97 → 97 | 1,51 → 1,51 s | 196 → 199 ms | 0 → 0 |

Ehrlich eingeordnet:
- Der klare Gewinn ist /progress (Blockierzeit −74 %). Auf den übrigen Seiten liegen die Unterschiede im Rauschen der Messung (±50 ms Blockierzeit zwischen Läufen); LCP war schon vorher unter dem Ziel von 2,5 s und ändert sich nicht messbar.
- Das Nachladen des Supabase-Clients verkleinert das Startpaket (z. B. /today im ersten Lauf 292 → 190 KB), der Teil wird aber kurz danach mit niedriger Priorität doch geladen. Je nach Lauf zählt Lighthouse ihn mit; die Blockierzeit ändert sich dadurch kaum.
- Die verbleibende Blockierzeit von ca. 300 ms stammt überwiegend aus React/Next selbst (ca. 72 KB) und dem Router; ohne Architekturwechsel kaum weiter zu senken.
- INP lässt sich mit Lighthouse-Navigation nicht messen; TBT ist die Ersatzgröße.

### Interaktionen (gemessen an E2E/Code)

| Ablauf | Vorher | Nachher |
|---|---|---|
| Gewicht eintragen (Heute) | 2 (Eingabe, Speichern) – Anzeige nach Serverantwort | 2 – Anzeige sofort |
| Versehentlich gelöschtes Gewicht wiederherstellen | nicht möglich (neu eintippen, Datum wählen) | 1 („Rückgängig“) |
| Plan-Training starten | 1 | 1 (ohne Abruf der Trainingsansicht) |
| Vorbereiteten Satz abschließen | 1 | 1 |
| Übungen eines anderen Trainingstags ansehen | Scrollen durch alle Tage | 1 („Übungen anzeigen“) |

### Tests

Typecheck, Lint, Unit 425 (neu: Achsenwerte des Diagramms), Integration 54, E2E 97 auf drei Viewports (neu: `fast-feedback.spec.ts` – Gewicht erscheint vor der verzögerten Serverantwort, Löschen + Rückgängig auch nach Neuladen, einklappbare Trainingstage), Production Build.

### Verbleibende Probleme und nächste Schritte
- Live-Nachmessung (eingebauter Browser auf Jasons Rechner) steht aus.
- iPhone/Safari und installierte PWA weiterhin nicht auf einem echten Gerät geprüft.
- Gewichtsdiagramm hat keine Zeitraumwahl (zeigt das ganze Jahr); bei sehr vielen Messungen überlagern sich die Punkte.
- Speichern eines Gewichts mit Datum auf der Fortschrittsseite aktualisiert Liste und Diagramm erst nach der Serverantwort (nur der heutige Wert auf „Heute“ ist optimistisch).
- Bei echten Nutzerdaten (RUM) wäre eine datensparsame Messung von LCP/INP nötig, um Laborwerte zu bestätigen; bewusst nicht eingebaut (keine Telemetrie ohne Einwilligung).
