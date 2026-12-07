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
