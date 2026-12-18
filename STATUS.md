# Status

Stand: 18.12.2026 (Drei Tabs: Training · Ernährung · Fortschritt; Ernährung 2.0: `docs/NUTRITION_2.md`; Training 2.0: `docs/TRAINING_2.md`; Audit 3: `docs/AUDIT_3.md`) · **Closed-Beta-Kandidat 0.9.0-beta.1 live (Migrationen 0001–0020 in der Cloud, Registrierung nur mit Einladungscode), siehe `BETA_READINESS.md`.** · **Neue Ausrichtung: Fokus auf Trainingstracking, Planerstellung, Progression und Bedienung; Nebenfunktionen ruhen (Feature Flags in `src/config/features.ts`). Aktuelle Bestandsaufnahme, Problemliste und Bewertung: `docs/FOCUS_AUDIT.md`.** · Live: alles bis einschließlich „Plan-Import ohne Nacharbeit“ (Migrationen 0001–0014 in der Cloud). Details je Runde in `AUDIT.md` und `CHANGELOG.md`.

## Gewicht: Statistik und Logbuch (2026-12-18, keine Datenbankänderung)
- Statistik-Karte (Verlauf, Höchst-/Tiefstwert mit Tagen seitdem, Trend, pro Woche) und Logbuch nach Monaten (Gewicht, gleitender Durchschnitt, Wochenrate relativ zum Ziel) nach Jasons Vorbild-Screenshots, eigenes Spotter-Design. Logik in `src/lib/domain/progress/weight-log.ts` (Unit-Tests). Fix: doppelter Suchbegriff beim sofortigen Tippen in der Lebensmittelsuche.
- Geprüft: Typecheck, Lint, Unit 751, Build, E2E mobil + Desktop 120/121 (Ausreißer war der gefundene Suchfehler, danach 8/8 wiederholt und Ernährung/Gewicht 31/31), Browser 390 und 320 px ohne Überlauf. Übungsbilder unverändert.

## Training ohne Startbereich oben (2026-12-18, keine Datenbankänderung)
- Jasons Wunsch nach iPhone-Test: Block „Nächste Einheit … starten“ oben auf Training entfernt; Start über Plankarten/Tagesansicht, offenes Training weiter oben fortsetzbar, „Freies Training starten“ in den Schnellzugriffen. Bilder unverändert (Prüfsummen identisch).

## Fortschritt → Kraft: Kraftanalyse neu (2026-12-18, Migration 20261218000001)
- Großer Kraftgraph je Übung (Zeitachse nach Datum, neongrüne Linie mit Fläche), Antippen/Ziehen/Pfeiltasten zeigen Datum, Wert, besten Satz mit RIR und geschätztes 1RM; Zeiträume 1M/3M/6M/1J/Gesamt; Kennzahlen 1RM (geschätzt), max. Gewicht, Wiederholungen, Volumen (Körpergewicht: Wiederholungen, Wiederholungen gesamt).
- Kennzahlen: aktuelle Leistung, Veränderung absolut und in % (ab 3 vergleichbaren Einheiten), Rekord, Vergleich mit dem Vorzeitraum (je Zeitraum ab 2 Einheiten). Abgebrochene Einheiten und Entlastungswochen zählen nicht für Vergleiche; rot nur bei bestätigtem Rückgang (zwei Einheiten in Folge).
- Plateau-Erkennung mit denselben Regeln wie die Progression (`classifyTrend` in `engine.ts`); Körpergewicht über Wiederholungen + RIR, unterstützte Übungen nur bei gleicher Unterstützung.
- Übungsauswahl mit Suche (Umlaute egal), Muskelgruppenfilter, Anpinnen (`exercise_preferences.pinned_at`, geräteübergreifend); Übersicht aller trainierten Übungen mit Bild, aktuellem Wert, Veränderung, Mini-Graph und PR-Symbol; Trainingshistorie je Übung (Sätze, bester Satz, Rekorde).
- Logik: `src/lib/domain/progress/strength-analysis.ts` (Unit-Tests). Daten: eine Abfrage (`getStrengthHistory`) für Kraftanalyse und Ziele statt bisher zwei. E2E: `e2e/strength.spec.ts`. Übungsbilder unverändert (Prüfsummen identisch).

## Drei Tabs: Training · Ernährung · Fortschritt (2026-12-18, keine Datenbankänderung)
- „Heute“ entfällt: Training ist die Startseite nach dem Login, `/today` (auch mit Parametern), alte PWA-Einträge und Login-Weiterleitungen führen auf `/training`. App-Manifest: Start `/training`, Kurzbefehle Training, Essen eintragen, Gewicht eintragen.
- Training: genau eine Hauptaktion oben (Training fortsetzen, auch von anderem Gerät → heute geplant → offen „nachholen“ → Ruhetag mit nächster Einheit), Kalender zeigt dieselben Zustände („Nachholen“, „Verpasst“). Freies Training als leiser Link.
- Workout: unter dem aktuellen Satz „Letztes Mal …“ und, wenn ableitbar, „Ziel heute …“ (aus der Progression, nicht beim ersten Mal); Rückgängig 8 s; ausgewählte Übung bleibt nach Neuladen; „Wird synchronisiert“ vs. echtes Offline getrennt.
- Planeditor: RIR als „x Wdh. übrig“, Hinweise auf untrainierte Muskeln gebündelt, Aufwärmen/Satzart/Notiz unter „Weitere Optionen“.
- Ernährung: Suchbegriff und Filter bleiben beim Zurück erhalten (pro Datum/Mahlzeit), nach dem Speichern leer.
- Fortschritt: „Kraft | Gewicht“ oben; Gewicht mit letztem Wert, „+ Gewicht eintragen“, Verlauf und Einträgen; zuletzt gewählte Ansicht bleibt beim Tabwechsel.
- Anatomische Übungsbilder unverändert: SHA-256 aller 1954 Dateien unter `public/exercises/` und `data/exercise-images/` vorher/nachher identisch, Zuordnungs- und Darstellungsdateien unverändert. Regel in `CLAUDE.md` erweitert.
- Geprüft: Typecheck, Lint, Unit 744 (neu: Kalender „Verpasst“/„Nachholen“, Vergleichswerte am Satz, gebündelte Hinweise), Build, Integration 74/74; E2E mobil 79/79 (11 Tests an „Heute“-freie Abläufe angepasst, KI-Erfassung mit Mock), kleines Handy + Desktop 117/117; Browser-Durchgang mit eigenem Testprofil (emuliert 390 × 844 und 320 px, kein echtes iPhone). Screenshots: `/mnt/project-files/reports/drei-tabs/`.

## Ernährung 2.0 (2026-12-17, Migration `20261217000001_nutrition_2.sql`)
- Bericht, Tests, Messwerte, offene Punkte: `docs/NUTRITION_2.md`.
- Übersicht mit Kalender, Budget (gegessen/verbleibend/verbrannt, verbrannte kcal nur auf Wunsch), Makros, Mahlzeitkarten mit eigenem Plus; Erfassen als eigene Seite mit Mehrfachauswahl und fester Speichern-Leiste (Suche, Foto, Barcode, Sprache/Text, Mahlzeiten, Eigene); Mahlzeitdetail mit Bearbeiten, Löschen, Kopieren, Als Mahlzeit speichern; Tagesanalyse; Wasser, Aktivitäten, Gewicht, Notizen; Ziele und Einstellungen unter `/nutrition/goals`. Suche serverseitig paginiert (`search_foods`), Suchverlauf und Favoriten pro Konto.
- Geprüft: Typecheck, Lint, Build, Unit 731, Integration 74/74, E2E mobil 78/78, kleines Handy + Desktop 116/116, Referenztest §26 grün.

## Training 2.0 – Phase 4: Entlastungswoche, Trainings als CSV, Abschlussbewertung (2026-12-16, Migration `20261216000001_deload_weeks.sql`)
- Entlastungswoche als Zustand (`deload_weeks` mit RLS, `workout_sessions.is_deload`): 7 Tage, halbe Sätze, gleiches Gewicht, 2 Wdh. weniger, RIR +2; Start über Plan-/Tagesmenü oder Ermüdungshinweis, vorzeitig beenden. Progression und Ermüdungshinweis ignorieren Entlastungstrainings. CSV-Export des Trainingsverlaufs (`/api/export/workouts`).
- Geprüft: Typecheck, Lint, Build, Unit 702, Integration 72/72, E2E mobil 74/74, kleines Handy + Desktop 111/111 (CSV-Schritt nach Neubau einzeln wiederholt); Abschlussbewertung in `docs/TRAINING_2.md` (kein Bereich bei 9, Gründe dort).

## Training 2.0 – Phase 3: Plan generieren, Scheibenrechner (2026-12-16, keine Datenbankänderung)
- `/training/generate`: Generator nur für den Plan (4 Schritte, Vorschau mit Kennzahlen, Muskelkarte, Begründung; aktivieren, nur speichern oder im Editor bearbeiten), ohne Profil, Gewicht oder Ernährungsziel zu ändern. Scheibenrechner im Training für Langhantel/SZ mit eigener Stange und Scheiben (gerätelokal). Fix: kein erfundener Gewichtseintrag mehr bei „Angaben ändern“.
- Geprüft: Typecheck, Lint, Build, Unit 693, Integration 71/71, E2E mobil 73/73, kleines Handy + Desktop 109/109; Messwerte in `docs/TRAINING_2.md`.

## Training 2.0 – Phase 2: Übersicht, Tagesansicht, Planeditor (2026-12-16, keine Datenbankänderung)
- Wochenkalender mit Blättern, Plankopf mit Trainingswoche, Tageskarten mit Übungsbildern und Status, Tagesansicht als Vollbild (`?tag=`) mit Muskelkarte und Start unten, Planeditor mit Tag-Tabs, Chips, Inline-Editor, Drag-and-drop für Tage und Übungen, Mehrfachauswahl, fester Speichern-Leiste; `/training/new`, Plan löschen (nur nicht aktive).
- Geprüft: Typecheck, Lint, Build, Unit 682, Integration 71/71, E2E mobil 70/70, kleines Handy + Desktop 104/104 (2 davon nach Testkorrektur einzeln wiederholt); Messwerte in `docs/TRAINING_2.md`.

## Training 2.0 – Phase 1: Trainingsmodus (2026-12-16, keine Datenbankänderung)
- Bericht, Tests, Messwerte und offene Punkte: `docs/TRAINING_2.md` (laufend für alle Phasen).
- Eine Übung im Fokus mit Übungsleiste (Bilder, Status), Satzzeile mit kg/Wdh./RIR/1RM, Vorschläge grau, „Rückgängig“ nach dem Haken, automatischer Wechsel zur nächsten offenen Übung, „Letztes Training“ mit Datum, 1RM und Rekord, Pausentimer im Daumenbereich, ein Einstellungsmenü (Name, Startzeit, RIR, Ton/Vibration, pausieren, zurücksetzen, abbrechen), Reihenfolge per Drag-and-drop.
- Geprüft: Typecheck, Lint, Build, Unit 667, Integration 71/71, E2E mobil 67/67, kleines Handy + Desktop 100/100.

## Audit 3: App-Audit und Fehlerbehebung (2026-12-13, keine Datenbankänderung)
- Bericht mit Befunden (P1–P3), Änderungen, Tests, Vorher/Nachher und Bewertungen: `docs/AUDIT_3.md`.
- Kern: neuer Plan mitten in der Woche gilt nicht mehr als verpasst (`planStartedOn` in `trainingState`), Bestätigungslink in anderem Browser meldet „bestätigt“ statt „ungültig“, Uhrzeiten im Verlauf in Nutzerzeitzone, kein Hydrationsfehler auf Heute, Aufwärmrampe folgt dem Arbeitsgewicht, Beenden-Dialog nennt das Ergebnis, `/workout` bietet offene Trainings anderer Geräte an, Wochenleiste und Verlauf mit Status, gesperrter KI-Abschnitt im Profil ausgeblendet.
- Geprüft: Typecheck, Lint, 653 Unit- und 71 Integrationstests, Build, E2E mobil 66/66 sowie kleines Handy + Desktop 98/98 (vorher mobil 38/66). E2E immer mit `--workers=1`.

## Closed Beta 0.9.0-beta.1 (2026-12-08, Migration 0020)
- Registrierung nur mit Einladungscode (Prüfung im Trigger `handle_new_user`), Höchstzahl aktiver Tester (aktuell 20), Testkonten über `app_metadata.beta_bypass`.
- `/admin` (nur `app_admins`): Zugang, Codes, Kennzahlen (Funnel, D1/D7/D14), Feedback mit Status und CSV, technische Fehler.
- „Feedback geben“ mit Kategorien, Screenshot und optionalen Technik-Infos; bereinigte Fehlerberichte (`docs/MONITORING.md`).
- Erster Start ohne „Ruhetag“, „Ohne Plan starten“; gesperrte KI-Erfassung ausgeblendet.
- Empfehlung, Bewertungen, Tests, Performance: `BETA_READINESS.md` (CONDITIONAL GO). Offene Voraussetzungen: `RELEASE_CHECKLIST.md` A, `KNOWN_ISSUES.md`.

## Funktioniert
- Registrierung mit E-Mail-Bestätigung, Login, Passwort zurücksetzen, Logout
- Onboarding in 7 Schritten (Entwurf übersteht Reload), nur Erwachsene ab 18
- Trainingsplan-Generator: Split nach Tagen, Volumen/Frequenz nach Muskelprioritäten, Ausschlüsse, Einschränkungen, Equipment, Zeitbudget; Begründung und Warnungen sichtbar; jede Änderung erzeugt eine neue Planversion
- Kalorien- und Makroziel mit nachvollziehbarer Herleitung (Mifflin-St Jeor bzw. Katch-McArdle, Sicherheitsgrenzen)
- Heute-Seite mit Tagesplan, Ziel und Hinweisen; Gewicht erfassen, Trend (EWMA) und Verlauf
- Übungsbibliothek mit 909 sichtbaren Übungen (82 gepflegte + 22 Studiogeräte und Varianten mit deutscher Anleitung + 805 aus der gemeinfreien Free Exercise DB; 5 zusammengeführte Dubletten bleiben für alte Einträge auflösbar), fehlertolerante Suche (Deutsch/Englisch, Tippfehler), Filter nach Muskelgruppe, Ausstattung und Art; eigene Übungen
- Profil: Theme, Gutschein einlösen (serverseitig, einmalig), Datenexport (JSON), Konto löschen
- PWA: Manifest, Icons, Offline-Seite, Service Worker mit kontrolliertem Update
- **Workout-Tracking (Phase 2)**: Training aus dem Plan oder frei starten, Sätze mit Gewicht/Wdh./RIR erfassen, Aufwärmsätze, Pausentimer (±15 s, Vibration), Übungen ersetzen/hinzufügen/überspringen/umsortieren, Notizen, Bildschirm bleibt an
- **Offline**: laufendes Training liegt auf dem Gerät, übersteht Reload und Funkloch; Übertragung automatisch und idempotent, älterer Stand überschreibt nie einen neueren
- **Auswertung beim Abschluss** (serverseitig): Status über die zentrale Statuslogik (≥90 % = vollständig), persönliche Rekorde (Gewicht, e1RM, Wdh. bei Gewicht), Progressionsempfehlung je Übung mit Begründung; nächste Einheit wird damit vorbelegt; befolgt/überschrieben wird erfasst
- Trainingsverlauf, Detailansicht je Training, Verlauf je Übung, Status auf „Heute"
- Gespeicherte Trainings korrigieren (Status, Rekorde, Empfehlungen werden neu berechnet; Empfehlungen nur, wenn keine neuere Einheit existiert) oder löschen
- Eigener Planeditor (Tag-Tabs, Drag-and-drop für Tage und Übungen, Mehrfachauswahl): Tage, Wochentage, Übungen, Sätze, Wiederholungsbereich, RIR, Pause, Aufwärmsätze, Dropsatz, Notiz; Live-Prüfung (Fehler blockieren, persönliche Entscheidungen wie Zeitbudget oder Equipment nur als Hinweis), Dauer- und Volumenberechnung wie beim Generator; aktiven Plan als Vorlage übernehmen

## Einheitliches Design aller Tabs (2026-12-13, keine Datenbankänderung)
- Das Design von „Training“ gilt jetzt für Heute, Ernährung, Fortschritt und Profil: gemeinsame Bausteine `TabHeader` (Datums-/Bereichszeile + große Überschrift), `SectionTitle` (fett statt grauer Großbuchstaben, gilt app-weit), `SectionLink` („Mehr ›“), `IconTile`, `listGroupClass`/`ListRowLink` (gruppierte Listen) und `QuickLinks` (Schnellzugriffe).
- Ernährung: Mahlzeiten als gruppierte Liste mit Symbol je Mahlzeit, „Wie gestern“ in der Zeile. Fortschritt: Schnellzugriffe, Übungsbilder in den Übungsdetails, Ziele mit Symbol. Profil: Konto- und Datenlinks als Listen mit Symbolen. Heute: Bereichslinks grau, Grün bleibt beim Startknopf.
- Keine neuen Abfragen, Tab-Cache unverändert. Unit 638 grün; E2E der betroffenen Bereiche (16 Tests, mobil) mit identischem Ergebnis wie main (6 bekannte veraltete Tests schlagen auf beiden an derselben Stelle fehl). Screenshots: Projektordner `reports/design-einheitlich/`.

## Übungsbilder (2026-12-13, keine Datenbankänderung)
- Jede Übung hat ein kleines Bild: eigenes Inline-SVG-Piktogramm je Bewegungsmuster (41 Haltungen) mit Gerät (Langhantel, Kurzhantel, Kettlebell, Kabel, Band) und hervorgehobenen Hauptmuskeln. Zuordnung als reine Logik in `src/lib/domain/exercises/figure.ts` (Unit-Tests), Zeichnungen in `src/components/training/exercise-figure-poses.ts`, Komponente `ExerciseThumb`.
- Platzhalter: Übungen mit Muster „Sonstiges“ (eigene Übungen, z. B. aus dem Import) zeigen eine stehende Figur mit hervorgehobenen Muskelgruppen.
- Bildquelle: bewusst keine Fotos der Free Exercise DB (Herkunft nicht belegt) und keine Bilder anderer Apps. Kein Netzwerkabruf, kein zusätzliches Bild-Caching nötig.
- Eingebaut in Bibliothek, Übungsseite (groß), Auswahl/Alternativen, Training, Planseite, Plan-Builder, Planvorschau, Workout, Trainingsauswertung.

## Plan-Import nach Betatest (2026-12-10, keine Datenbankänderung)
- Ursachen, Änderungen, Tests und offene Punkte: `docs/IMPORT_BETATEST.md`. Kern: Studio-Ausstattung wurde als „nichts vorhanden“ gelesen (`src/lib/domain/training/equipment.ts`), Import jetzt sichtbar unter „Dein Plan“, „Speichern und aktivieren“/„Nur speichern“, Einheit frei wählbar und auf der aktiven Planseite startbar, Onboarding ersetzt importierten Plan nicht mehr.
- Nicht getestet: echtes iPhone (Safari, Chrome, PWA). Veraltete Anzeige nach Import in Chromium nicht nachstellbar.

## Satzeingaben prüfen (2026-12-10, keine Datenbankänderung)
- Eine Quelle für die Grenzen: `src/lib/domain/workout/set-input.ts` (Gewicht 0–1000 kg mit max. 2 Nachkommastellen, Wdh. 0–200 ganzzahlig, Dauer 0–3600 s ganzzahlig, RIR/RPE 0–10 in halben Schritten; gleich wie DB-Checks und Server-Schema).
- Training: ungültige Eingabe bleibt sichtbar, Feld `aria-invalid`, Meldung als `role="alert"`, Haken gesperrt; gespeichert wird „keine Angabe“ statt alter oder begrenzter Wert. `applyAction` rundet/begrenzt nicht mehr und lehnt Abhaken bei ungültigen Werten ab.
- Progression: `usableSets` entfernt Sätze mit ungültigem Gewicht/Wdh. und verwirft ungültige RIR.
- Geprüft: Typecheck, Lint, 607 Unit- und 71 Integrationstests, Build, E2E `e2e/set-input.spec.ts` (mobil, kleines Handy, Desktop) plus komplette E2E-Suite.

## Plan-Generator 1.3.2 (2026-12-09, live über PR #20, keine Datenbankänderung)
- Ganzkörpertage ab 55 Minuten (`CONSOLIDATE_MIN_SESSION_MINUTES` in `src/lib/domain/training/generator.ts`): Vor einer weiteren Übung werden freie Arbeitssätze einer vorhandenen Übung für denselben Muskel genutzt (max. 3 Sätze bei Einsteigern, sonst 4; keine Aufstockung schwerer Übungen bis 6 Wdh.; offene Übungswünsche haben Vorrang). Fortgeschrittene 3 × 60 min: 9,6,8 → 7,6,7 Übungen je Tag, 59 → 58 Wochensätze. Einsteiger sind nicht betroffen (ihre Übungen haben bereits 3 Sätze).
- Keine Sprungstelle bei 61 Minuten (anfangs galt die Regel nur für 55–60 min; 3 × 61 min ergab dann 9,7,7 Übungen). Unter 55 Minuten unverändert: dort kostete das Bündeln in Vergleichsläufen Wochensätze.
- `assignWeekdays`: Bei 2–3 Tagen mit nur teilweise gewählten Wochentagen werden die fehlenden Tage mit größtmöglichem Abstand ergänzt, auch über das Wochenende (2 Tage mit Sonntag: Do + So statt Mo + So).
- Geprüft: Typecheck, Lint, 583 Unit-Tests nach Merge mit `main` (neu: Abstand der Wochentage, Bündeln bei 60/61 min, Einsteiger, Übungswünsche), Build, Vercel-Preview. **Integration und E2E nicht ausgeführt** (kein Docker auf dem Rechner); Merge ohne diese Tests von Jason am 09.12.2026 freigegeben, weil reine Domänenlogik und die E2E-Hauptstrecke einen 4-Tage-Split nutzt.

## Newsletter-Einwilligung (2026-12-08, Migration 0019)
- Registrierung: freiwilliges, nicht vorausgewähltes Häkchen „Newsletter (Neuigkeiten, Angebote, Updates)“, getrennt von den Bedingungen. Profil: an-/abmelden für alle Konten.
- Gespeichert in `consents` (`newsletter`) mit Zeitpunkt und Textversion; Registrierung über Trigger `handle_new_user`. Liste: `select * from public.newsletter_subscribers();` (nur Dashboard).
- Noch kein Versand und kein Double-Opt-in, siehe `docs/NEWSLETTER.md`.
- Tests: Unit `consent/__tests__/newsletter.test.ts`, Integration `newsletter-consent.test.ts`, E2E in `e2e/core-flow.spec.ts`.

## Trainingsbild zum Teilen (2026-12-08, keine Datenbankänderung)
- Auswertung nach dem Training (= Verlaufsdetail) hat „Als Bild teilen“: PNG 1080 × 1920 (Story-Format) mit Datum, Name der Einheit, bewegtem Gewicht, Dauer, Sätzen, Übungen, neuen Rekorden und bestem Satz je Übung, Spotter-Marke.
- Daten aus `buildShareCard` (`src/lib/domain/workout/share-card.ts`, auf Basis von `sessionFigures`, Unit-Tests); gezeichnet mit Canvas im Browser (`src/components/workout/share-image.ts`), kein Upload. Teilen über Web Share API mit Datei, sonst „Bild speichern“ (Download).
- Ohne Gewicht zeigt das Bild Wiederholungen bzw. gehaltene Zeit statt „0 kg“; unbekannte Dauer wird weggelassen.
- Tests: Unit `share-card.test.ts`, E2E in `e2e/workout.spec.ts` (Bildgröße, Download). Nicht automatisch prüfbar: Teilen-Menü auf echtem iPhone/Android.

## Tabwechsel ohne Ladeblitz (2026-12-08, keine Datenbankänderung)
- Haupt-Tabs mit `"use cache: private"` (`TAB_CACHE` in `src/lib/tab-cache.ts`): Inhalt kommt mit dem Vorladen der Tab-Leiste, Wechsel ohne „Wird geladen“; URL-Parameter werden im Browser ausgewertet (`UrlVariant`, `WhenParam`, `DiaryDayFromUrl`, `UpdatedNotice`).
- Hintergrund-Aktualisierung nach 60 s (`FreshOnReturn`), Änderungen über `revalidatePath` sofort sichtbar.
- Gemessen (Chromium, iPhone-Viewport, kein echtes iPhone): erneut besuchte Tabs 375 → 70 ms (Median), Platzhalter 9/9 → 0/9. Details: `docs/TABWECHSEL.md`.
- Tests: E2E `e2e/tab-freshness.spec.ts` (Handy, kleines Handy, Desktop); datumsabhängige Starttests akzeptieren jetzt auch „vorziehen“/„nachholen“.

## UX-Audit 2 (2026-12-07, Migration 0017)
- Zentrale Trainingslogik `trainingState` (`src/lib/domain/training/next.ts`) für Heute und Training; abgebrochen ≠ erledigt.
- Planbibliothek `/training/plans`, Planansicht `/training/plans/[id]`, Bearbeiten als neue Version ohne Namenszusatz (`savePlanEdit`), Umbenennen/Duplizieren/Archivieren (`plan-actions.ts`).
- Fortschritt: Zeiträume (`ReportPeriod`), Zeitzonen-korrekte Wochen (`startOfDayInZone`), Arbeitssätze statt Muskelsumme.
- Übungsdubletten: `src/lib/domain/exercises/duplicates.ts` (IDs bleiben, Verlauf zusammengefasst).
- Bericht, Bewertung und Messungen: `docs/UX_AUDIT_2.md`.

## Design-Überarbeitung „Heute“ und Training (2026-12-07, keine Datenbankänderung)
- „Heute“: `TodayHero` (`src/components/workout/today-hero.tsx`) mit genau einer Hauptaktion; nicht beendetes Training kompakt (`ResumeRemote compact`).
- Training: aktueller Satz über `currentSet` (`src/lib/domain/workout/session.ts`, Unit-Tests), Scroll in die Mitte nach dem Abhaken, Pausentimer kompakt mit Fortschritt.
- Buttons/Felder vereinheitlicht (`src/components/ui/button.tsx`, `field.tsx`), Diagramme mit Einheit (`LineChart unit`).
- Geprüft: Typecheck, Lint, 491 Unit, 58 Integration, 108 E2E (Handy, kleines Handy, Desktop) grün; Playwright-Walkthrough 390 × 844 und 1280 × 860 inkl. simulierter Bildschirmtastatur (500 px Höhe).

## Bedienwege aus dem Live-Test (2026-12-07, keine Datenbankänderung)
- Flexible Plantage: nächste Einheit per Rotation (`nextFlexibleDay` in `src/lib/domain/training/week.ts`), auf „Heute“ als Hauptknopf; Wochenfortschritt zählt flexible Tage.
- Satz-Haken idempotent (`completeSet`), Wiedereröffnen als eigene Aktion (`reopenSet`) im Satzmenü.
- Modale Fenster (`useModalDialog`) und Schnellzugriffe vertragen das Verstecken/Wiedereinblenden von Seiten (Next.js `cacheComponents`/Activity).
- Foto-Erfassung: Verfügbarkeit vorab (`mealScanAvailability`), manueller Ersatz führt in die manuelle Eingabe.
- Abschluss ohne Fehlerton: „Gespeichert · wird synchronisiert“, Warnung nur bei echtem Problem.
- Tests: E2E `e2e/shortcuts.spec.ts` (Handy, kleines Handy, Desktop).

## Neu in „Training First“ (2026-12-07)
- Satzerfassung: Vorher-Spalte auch mobil, Gewicht wird für folgende offene Sätze übernommen, Aufwärmrampe aus dem Arbeitsgewicht, Satztypen Arbeits-/Aufwärm-/Top-/Back-off-/Drop-Satz über Menü, Tippfehler-Hinweis
- Progression (Engine 1.1.0): Steigerung nach einer Einheit bei RIR im Ziel, Verlaufsbewertung (Fortschritt, schlechter Tag, Abfall, Stagnation, Schwankung), eigene kleinste Gewichtsstufe, Empfehlung auf der Trainingsseite, Rekorde nur aus Arbeits-/Top-/Back-off-Sätzen und mit Plausibilitätsprüfung
- Sync: Wiederholung mit wachsendem Abstand nach Fehlern, sofort beim Zurückkehren in die App
- Einheit aus dem Verlauf wiederholen; Builder: Tag duplizieren
- Generator 1.2.0: freie Zeit für zu kurz gekommene Muskeln, Vergleich mit Plan ohne Prioritäten
- Fortschritt: Kraftentwicklung je Übung, Trainingsziele (Tabelle `training_goals`), direkte/indirekte Sätze im Wochenrückblick
- 16 Studiogeräte (Migration 0013), Beta-Feedback (Tabelle `beta_feedback`), 14-Tage-Simulation als Test
- Nicht gebaut: Distanzübungen, eigene Erfassung einseitiger Übungen, Drag-and-drop, Plan archivieren, Mehrfachauswahl beim Hinzufügen

## Neu in Iteration 1 „Alltagsnutzung" (live)
- Lokale Trainingsdaten und Entwürfe (Onboarding, Plan-Builder) sind je Konto getrennt; ein anderes angemeldetes Konto sieht oder überträgt sie nie (zusätzlich serverseitig geprüft)
- Nicht beendetes Training wird auf anderen Geräten angeboten („Hier fortsetzen" oder verwerfen)
- Konflikterkennung zwischen Geräten: Hat ein anderes Gerät seit dem letzten bestätigten Stand gespeichert, wird nicht überschrieben; der Nutzer wählt den gültigen Stand. Anderswo beendete Trainings werden erkannt
- Pausentimer: anhalten/fortsetzen, Signalton (abschaltbar), Überziehung wird angezeigt; keine Pause direkt vor einem Drop-Satz
- Satztyp per Antippen der Satznummer (Arbeits-, Aufwärm-, Drop-Satz); Anstrengung wahlweise als RIR oder RPE (gespeichert wird RIR)
- Alternativen beim Ersetzen nach Zielmuskeln/Bewegungsmuster, nur mit vorhandener Ausstattung, ohne ausgeschlossene Übungen, Einschränkungen markiert
- Trainingsübersicht: Wochenfortschritt je Trainingstag, nächste Einheit mit Start, Übungen/Arbeitssätze/Muskelgruppen je Tag
- Zusammenfassung: trainierte Muskelgruppen, Vergleich mit der letzten vergleichbaren Einheit (Sätze, Volumen, geschätztes 1RM je Übung)
- Übungsverlauf mit Diagramm (geschätztes 1RM, schwerster Satz, Volumen bzw. Wiederholungen bei Körpergewicht)

## Neu in Iteration 2 „Ernährungstagebuch" (live)
- Tagebuch je Tag mit Tagesnavigation, Frühstück/Mittag/Abend/Snacks und eigenen Mahlzeiten; Summe und Makros gegen das Tagesziel, fehlende Werte werden ausgewiesen statt als 0 gezählt
- Lebensmittelsuche: beim Tippen in der eigenen Datenbank (fehlertolerant, Marke + Produkt), Open Food Facts nur auf Knopfdruck (Nutzungsbedingungen: keine Suche beim Tippen, max. 10 Suchen/min); Treffer mit Barcode werden serverseitig zwischengespeichert (Quelle und Lizenz gespeichert)
- Menge in g/ml oder Portionen aus den Produktdaten, Live-Vorschau der Nährwerte; Einträge speichern einen Snapshot
- Bearbeiten (Menge, Mahlzeit), löschen, „Wie gestern" kopieren, zuletzt verwendete Einträge mit einem Tipp erneut eintragen, manuelle Einträge
- Offline-Erfassung mit kontogebundener Warteschlange; älterer Stand überschreibt nie einen neueren

## Neu in Iteration 3 „Lebensmittel-Werkzeuge" (live)
- Barcode-Scanner im Hinzufügen-Dialog: eingebauter BarcodeDetector (Android Chrome) oder ZXing (iOS Safari, Desktop), EAN-8/13, UPC-A/E, Taschenlampe falls verfügbar, Code zählt erst nach zwei gleichen Lesungen mit gültiger Prüfziffer; ohne Kamera oder ohne Erlaubnis manuelle Eingabe
- Unbekannter Barcode: eigenes Lebensmittel mit diesem Barcode anlegen (nur für dich sichtbar); eigene Lebensmittel auch über die Suche anlegbar; Plausibilitätsprüfung kcal vs. Makros (Hinweis), harte Grenzen (z. B. max. 950 kcal/100 g, Makros ≤ 100 g)
- Kalorien-/Makroziel selbst festlegen (gilt ab heute, Historie bleibt): mind. 1200 kcal, Fett mind. 0,6 g/kg, Kohlenhydrate aus Restkalorien; Hinweis unter Grundumsatz

## Neu in Iteration 4 „Startseite" (live)
- „Heute": Essen eintragen und Scannen direkt (Mahlzeit passend zur Uhrzeit vorausgewählt), letzten Eintrag mit einem Tipp wiederholen
- Verknüpfung Training/Ernährung: Beobachtung „heute trainiert, X g unter Proteinziel" (nur ab 17 Uhr, nur bei vollständigen Proteinangaben, mit Grundlage)

## Neu in Iteration 5 „Datenbank-Block" (live)
- Migration `20261206000005_daily_use.sql` (nur additiv): Pausenzeit am Training, Tabelle `training_day_overrides` mit RLS, Snapshot-Spalten für `meal_items`/`recipe_ingredients`, Transaktionsfunktion `save_food_collection`, `sync_workout` überträgt die Pausenzeit (abwärtskompatibel)
- Training pausieren: Uhr bleibt stehen, laufende Satzpause wird mit angehalten, Pausenzeit wird gespeichert und von der Dauer abgezogen (Training, Zusammenfassung, Verlauf über eine Funktion `activeSeconds`); übersteht Reload und Gerätewechsel
- Trainingstag nur für diese Woche überspringen oder auf heute bis Sonntag verschieben, zurücknehmbar; der Plan bleibt unverändert. „Heute" und „Training" nutzen dieselbe Wochenlogik (`week.ts`): gleiche Zahlen für Fortschritt, „heute dran" und nächste Einheit, verpasste Tage werden zum Nachholen angeboten
- Mahlzeit aus dem Tagebuch als Vorlage speichern und mit einem Tipp wieder eintragen (Bestandteile einzeln änderbar)
- Rezepte mit Zutaten aus Suche, Scan oder manuell, Portionenzahl, Werte je Portion; portionsweise eintragen (Snapshot). Rezept- und Mahlzeitverwaltung unter Ernährung → Buch-Symbol. Löschen einer Vorlage ändert keine Tagebucheinträge

## Neu in Iteration 6 „Trainingsdetails" (live)
- Migration `20261206000006_training_details.sql` (nur additiv): Tabelle `exercise_preferences` mit RLS, Check-in-Spalten an `workout_sessions`, `sync_workout` überträgt die Supersatz-Gruppe
- Supersätze im Training: Übung mit der nächsten verbinden oder lösen, Anzeige A1/A2; Pause erst nach der letzten Übung der Runde; Gruppen bleiben beim Umsortieren/Entfernen stimmig (`normalizeSupersets`)
- Eigene Standardpause und dauerhafte Notiz je Übung (Übungsmenü → „Für diese Übung merken"); Pause: eigene > Plan > 90 s, Anzeige „(eigene)"
- Check-in nach dem Training: Anstrengung 1–10, Energie, Beschwerden (optional, Hinweis auf ärztliche Abklärung); änderbar; beeinflusst keine Empfehlungen

## Neu in Iteration 7 „Halte- und assistierte Übungen" (live)
- Migration `20261206000007_timed_sets.sql` (nur additiv): `workout_sets.duration_seconds` (0–3600), `sync_workout` überträgt die Dauer; ältere App-Stände senden keine Dauer und laufen weiter
- Erfassungsart je Übung im Katalog (`loadMode`: Last, Unterstützung, Zeit). Halteübungen (Plank): Spalte „Sek." statt Wdh., Abhaken erst mit Dauer, Vorbelegung aus der letzten Einheit, Vergleich in Sekunden, Verlaufsdiagramm „Längster Satz"; keine Rekorde oder Gewichtsempfehlungen
- Unterstützte Übungen (Klimmzüge unterstützt): Spalte „Hilfe kg" mit Hinweis „weniger ist schwerer". **Fehler behoben:** Bisher wurde Unterstützung wie Last behandelt; die Progression empfahl dadurch mehr Unterstützung, und es entstanden falsche Gewichts-/1RM-Rekorde und Volumen. Jetzt: Progression reduziert die Unterstützung, keine Last-Rekorde, kein Volumen, Vergleich „Unterstützung 30 → 20 kg" als Fortschritt
- Eine Satzdarstellung für alle Ansichten (`describeSet`: „80×8", „8 Wdh.", „−25 kg×8", „45 s") und eine Definition „erledigter Arbeitssatz" (`isDoneWorkingSet`) für Training, Auswertung, Zusammenfassung und Verlauf
- kg/lb bewusst zurückgestellt: gespeicherte Empfehlungstexte enthalten „kg", Steigerungsschritte und Hantelscheiben sind kg-basiert; eine reine Anzeigeumrechnung würde krumme Werte (z. B. 2,5 kg = 5,51 lb) und widersprüchliche Texte erzeugen. Nötig wäre: Einheit im Profil, Schritte je Einheit, Empfehlungstexte bei Anzeige erzeugen statt speichern

## Neu in Iteration 8 „Plan weiterentwickeln" (live, 4ae0fab)
- Migration `20261206000008_plan_versions.sql` (nur additiv): `training_days.continues_day_id`, Funktionen `insert_plan_days` (gemeinsam genutzt), `create_plan_version` (neue Version eines eigenen Plans, Schutz gegen parallele Änderungen), `create_training_plan` übernimmt zusätzlich `continuesDayId`. Überspringen/Verschieben der laufenden Woche wird auf den fortgeführten Tag kopiert
- Änderungen aus dem Training übernehmen: Im Verlauf eines Plan-Trainings zeigt „Abweichungen vom Plan“ erkannte Unterschiede (ersetzt, entfernt, hinzugefügt, Satzzahl, Reihenfolge, Supersätze). Jede Änderung ist einzeln abwählbar; übernommen wird nur auf Knopfdruck als neue Planversion. Frühere Versionen und Trainings bleiben unverändert; der Server berechnet die Änderungen selbst neu (keine Übernahme ungeprüfter Client-Daten)
- Wochenlogik: Einheiten früherer Planversionen zählen für den fortführenden Tag (`lineageResolver`), damit ein heute erledigter Tag nach der Übernahme nicht wieder als offen erscheint
- Plan-Builder: Supersätze festlegen (Verbinden/Lösen je Übung, Anzeige A1/A2, gleiche Regeln wie im Training über `training/supersets.ts`); „Plan selbst anpassen“ führt die Tage des bisherigen Plans fort
- **Fehler behoben:** Beim Öffnen von „Plan selbst anpassen“ nach einem zuvor erstellten Plan zeigte der Builder noch den alten Stand (Next.js behält den Zustand besuchter Seiten) und speicherte ihn

## Trainingspläne importieren und teilen (live, 80ba24b)
Details, unterstützte Apps, Datenumfang und Grenzen: `docs/IMPORT.md`.
- Migration `20261206000009_plan_import_share.sql` (nur additiv): `insert_plan_days` übernimmt zusätzlich Startgewicht/Satzstil, Tabellen `plan_imports` und `plan_shares` mit RLS, Funktionen `import_training_plan` (Transaktion, idempotent, Duplikatschutz), `create_plan_share`, `get_shared_plan`, `activate_training_plan`
- Import per Alpha-Progression-Link, Hevy-API-Schlüssel, Text, CSV (Hevy/Strong/eigene Tabelle), JSON (Spotter/Hevy); nicht unterstützte Links (Hevy-Freigabe, Strong, Boostcamp …), PDF und Bilder werden ehrlich abgelehnt mit Alternativen
- Vorschau: Quelle, Name, Tage, Übungen, Wochensätze, zugeordnete/unsichere/fehlende Übungen, fehlende Angaben; alles bearbeitbar; Ergänzungen durch Spotter markiert; aktiver Plan wird nur auf ausdrückliche Wahl ersetzt; gespeicherte Pläne später aktivierbar
- Optionale Optimierung mit einzeln wählbaren, begründeten Vorschlägen
- Teilen per Link (`/share/plan/<Token>`), QR-Code, Teilen-Menü, Widerruf; öffentliche Vorschau ohne Konto; Import nach Registrierung; ohne Gewichte/Körperdaten/Verlauf, Notizen nur auf Wunsch; JSON-Export des eigenen Plans
- SSRF-Schutz für externe Abrufe (Allowlist, Weiterleitungs- und DNS-Prüfung, Größen- und Zeitlimit)

## Korrekturen aus dem Live-Test (live, keine Datenbankänderung)
- Ernährung: grob widersprüchliche Angaben werden beim Speichern abgelehnt (`energyConflict`: kcal deutlich unter 4 × Protein + 9 × Fett, z. B. 0 kcal bei 20 g P / 15 g KH / 5 g F). Fehlende Werte, Rundungen, Erythrit (KH ohne kcal) und Alkohol (mehr kcal) bleiben möglich. Gilt für manuelle Einträge und eigene Lebensmittel. Manuelle Einträge sind nachträglich bearbeitbar (Werte, Mahlzeit, Löschen)
- Lebensmittelsuche: 61 Grundnahrungsmittel (USDA FoodData Central SR Legacy, gemeinfrei) liegen in der App und werden im Browser durchsucht – auch bei Ausfall von Open Food Facts oder des Servers. „Manuell eintragen“ direkt in der Suche (Suchbegriff wird übernommen)
- Plan-Generator 1.1.0: zuerst Grundabdeckung (Oberkörper: horizontales Drücken, Rudern, vertikales Ziehen; Unterkörper: Kniebeuge- und Hüftmuster; Ganzkörper abwechselnd), danach Extrasätze für Prioritäten. Beim Kürzen für das Zeitbudget fallen zuerst Extras weg, Grundübungen nur bis 2 Sätze (bei sehr kurzen Einheiten notfalls). Nur die erste Hauptübung eines Tages wird schwer trainiert
- Onboarding/„Angaben ändern“: Vorschau des neuen Plans vor dem Aktivieren; der bisherige Plan bleibt bis zur Bestätigung aktiv

## Gesamt-Überarbeitung, Runde 4: Engine je Ziel, Entlastungswoche
- `src/lib/domain/progression/fatigue.ts` (e1RM-Reihen, Tagesform aus Check-in) → `assessFatigue`; Abfrage `getFatigueAssessment` (6 Wochen) auf der Trainingsseite
- Plan-Begründung je Ziel, Engine 1.1.1
- Tests: Unit 354, Integration 51, E2E 85 (alle grün)

## Gesamt-Überarbeitung, Runde 3: Adaptives Kalorienziel
- `src/server/adaptive.ts` liest 28 Tage Ernährung und Gewicht, `dailyRecords` + `adaptiveEstimate` (Domain, getestet) rechnen; Übernehmen/Rückgängig in `target-actions.ts` (Server rechnet neu, speichert nur den bestätigten Wert)
- Neues Ziel als `method = 'adaptive'` mit Herleitung in `explanation.adaptive`; Rückgängig legt das vorherige Ziel erneut ab heute an
- Tests: Unit 348, Integration 51, E2E 83 (alle grün)

## Gesamt-Überarbeitung, Runde 2: Eigene Portionen
- Tabelle `user_food_portions` (Migration 0012, RLS nur eigene Zeilen); Schlüssel je Lebensmittel `food:<id>`, `ean:<barcode>` oder `basic:<name>` (`src/lib/domain/nutrition/portions.ts`)
- Vorauswahl der zuletzt genutzten Menge aus dem Tagebuch; offline nur Standardportionen
- Tests: Unit 345, Integration 51, E2E 78 (alle grün, 07.12.2026)

## Gesamt-Überarbeitung, Runde 1: Übungsbibliothek und eigene Übungen
- 809 zusätzliche Übungen aus der Free Exercise DB (The Unlicense, gemeinfrei), deutsche Namen von Spotter, Synonyme für häufige Bezeichnungen; 71 Dubletten auf bestehende IDs abgebildet (keine ID geändert). Bewegungsmuster, Ausstattung und Muskeln regelbasiert abgeleitet (`scripts/exercises/build-library.mts`, stichprobenartig getestet)
- Für Bibliotheksübungen gibt es noch keine geprüfte deutsche Anleitung: angezeigt wird das englische Original mit Quellenangabe, keine erfundene Übersetzung, keine Fehlerliste
- Der Plan-Generator nutzt weiterhin nur die 82 gepflegten Übungen; Suche, Plan-Builder, Import-Zuordnung und Training nutzen alle
- Import-Zuordnung: gepflegte Übungen gewinnen bei Gleichstand; spezifischere Varianten (Ketten, Bänder, Griffe) zählen weniger, wenn sie in der Eingabe nicht vorkommen. Bisher abgelehnte Bezeichnungen wie „Wadenheben sitzend“ oder „Bankdrücken eng · Multipresse“ werden jetzt korrekt zugeordnet
- Eigene Übungen: im Training direkt aus der Suche anlegen („… als eigene Übung anlegen“), in der Bibliothek anlegen/bearbeiten; Zielmuskeln, Ausstattung, Bewegung, Erfassung (Gewicht/Unterstützung/Zeit), einseitig, Notiz. Offline verfügbar (je Konto im Gerät), serverseitig geprüft (nur eigene IDs), Auswertung/Rekorde/Empfehlungen wie bei Katalogübungen. Entfernen löscht unbenutzte Übungen; benutzte werden archiviert (Verlauf bleibt lesbar), Wiederherstellen möglich
- Migration 0010 (Bibliothek, additiv) und 0011 (Spalten `load_mode`, `unilateral`, `archived_at`; Namenslänge für neue eigene Übungen)

## Gesamt-Überarbeitung, Runde 5: Wochenrückblick
- Karte „Wochenrückblick“ auf `/progress` (`?woche=JJJJ-MM-TT`, Standard: letzte abgeschlossene Woche). Logik in `src/lib/domain/report/weekly.ts` (Unit-Tests), Abfrage in `src/server/report-queries.ts`, E2E `e2e/weekly-report.spec.ts`. Keine Migration.

## Gesamt-Überarbeitung, Runde 6: Kontrast, PWA, Sicherheit
- Light-Theme-Farben auf WCAG AA (`--primary` #26772d, `--warning` #92580a), Mindestschrift 12 px; Werte in `docs/DESIGN_SYSTEM.md`
- Service Worker v3: statischer Cache auf 250 Einträge begrenzt; Manifest-Kurzbefehle Training/Ernährung
- Datenexport `/api/export` vollständig (inkl. `own_exercises`, `own_foods`, `user_food_portions`, `promo_redemptions`, `coach_recommendations`), E2E prüft das
- E2E komplett: 88/88 grün

## Essen fotografieren – KI-Mahlzeitenerkennung (Branch, Migration 0015)
- Foto (Kamera/Galerie, optional zweiter Blickwinkel) → KI trennt Bestandteile, schätzt Mengen mit Spanne, stellt Rückfragen zu verdeckten Kalorien → Spotter rechnet Nährwerte deterministisch aus USDA-Referenzen (161 Grundlebensmittel), eigener Datenbank oder geprüftem Etikett. Details: `docs/MEAL_SCAN.md`.
- **Essen einsprechen** (08.12.2026, Migration 0018): Mahlzeit per Sprache (Spracherkennung des Browsers, Ersatz: Textfeld/Tastatur-Diktat) oder Text beschreiben → gleiche KI-Erkennung und Prüfansicht wie beim Foto, Nährwerte rechnet Spotter. Gleicher Freischaltcode und gleiches Tageslimit. Details: `docs/MEAL_SCAN.md` → „Essen einsprechen“. Auf einem echten iPhone noch nicht getestet.
- Ergebnis: Gesamt-kcal, plausibler Bereich, größte Unsicherheit, Makros, Bestandteile mit Klein/Mittel/Groß, Waagen-Eingabe, Austauschen/Entfernen/Hinzufügen, Rückgängig, Freitext-Korrektur (lokal, sonst KI), Vorschlag gespeicherter Mahlzeit, „Als Vorlage speichern“, Eintragen mit 6 s Rückgängig.
- Einwilligung (getrennt für Personalisierung), Widerruf und Verlauf löschen im Profil; Foto ohne Metadaten, nie gespeichert.
- Server: austauschbarer Anbieter (Anthropic, Mock für Tests), strukturierte Ausgabe + Servervalidierung, Tageslimits Free/Pro, Kosten/Dauer je Analyse in `meal_scans`, Duplikat- und Parallelschutz, Abbrechen, Ausfall ohne Limitverbrauch.
- **Offen:** `ANTHROPIC_API_KEY` und `SUPABASE_SECRET_KEY` in Vercel; Genauigkeit mit gewogenen Mahlzeiten nicht gemessen (`pnpm meal-scan:eval`); echte Antwortzeit und Kosten nicht gemessen (nur geschätzt).

## Bewusst noch nicht verfügbar (ehrlich gekennzeichnet)
- KI-Coach (Phase 4), Integrationen (Phase 5), Bezahlung (Phase 6), kg/lb
- Rechtstexte sind als ungeprüfte Entwürfe markiert

## Tests (letzter Lauf, 2026-12-07, Branch Foto-Erfassung)
| Prüfung | Ergebnis |
|---|---|
| Typecheck (`tsc` strict) | ✅ |
| Lint | ✅ 0 Fehler, 0 Warnungen |
| Unit (Domänenlogik) | ✅ 468/468 |
| Integration (RLS, Datentrennung, Abo/Gutschein/Zähler, Workout-Sync, Mahlzeiten/Rezepte, Tagesverschiebung, Pausenzeit, Übungseinstellungen, Check-in, Supersätze, Satzdauer, Planversionen, Plan-Import/-Teilen, Übungsbibliothek, eigene Übungen, Foto-Erfassung) | ✅ 57/57 |
| E2E (Pixel 7, iPhone SE, Desktop) inkl. Training, Offline, Korrektur, Plan-Builder, Gerätewechsel mit Konflikt, Kontowechsel, Timer/Satztyp/RPE, Ernährungstagebuch (Open Food Facts über lokalen Ersatzdienst `e2e/off-mock.mjs`, `OFF_BASE_URL`), Startseite, Pausieren, Überspringen, Mahlzeiten/Rezepte, Supersatz/Standardpause/Check-in, Halteübung/Unterstützung, Plan-Übernahme, Supersätze im Builder, Plan-Import (AP-Link, Text, Hevy-API über Ersatzdienst `e2e/import-mock.mjs`) und Teilen, OFF-Ausfall mit Grundnahrungsmitteln, manuelle Eingabe prüfen/bearbeiten, Planvorschau, Rückgängig beim Löschen, Bibliotheksfilter, eigene Übung im Training, Essen fotografieren (Test-Anbieter) | ✅ 102/102 |
| Build | ✅ |

## Behobene Fehler in dieser Phase (Auswahl)
- Service Worker lud die Seite beim ersten Besuch neu und löschte dabei Formulareingaben
- Nach einem Validierungsfehler wurde die E-Mail-Adresse im Formular geleert (React-19-Formular-Reset)
- Onboarding-Buttons reagierten vor der Hydration nicht → jetzt bis zur Bereitschaft deaktiviert
- Nutzungszähler-Funktion war für angemeldete Nutzer aufrufbar → jetzt nur serverseitig

## Bekannte Grenzen
- Training auf zwei Geräten gleichzeitig: Konflikte werden erkannt, aber nicht satzweise zusammengeführt; der Nutzer wählt einen Stand. Schreiben beide Geräte in derselben Sekunde, kann ein Konflikt unbemerkt bleiben (Prüfung vor dem Speichern, nicht atomar in der Datenbank).
- kg/lb folgt noch (siehe Iteration 7). Abweichungen werden nur für Trainings der aktuellen Planversion angeboten; ein älteres Training lässt sich nach einer Planänderung nicht mehr übernehmen. Drei Übungen im Supersatz entstehen, indem man eine Übung mit einem bestehenden Supersatz dahinter verbindet. Dauerhafte Übungseinstellungen lassen sich nur online speichern.
- Verschieben geht nur innerhalb der laufenden Woche (heute bis Sonntag). Gespeicherte Mahlzeiten und Rezepte laden nur mit Verbindung; einmal geladen, funktioniert das Eintragen offline.
- Ernährung: Die Seite ist ohne Netz nur erreichbar, wenn sie geöffnet ist (kein Offline-Cache der Seite); Einträge selbst werden offline gesichert. Ohne `SUPABASE_SECRET_KEY` in Vercel werden Online-Treffer nicht zwischengespeichert (Suche funktioniert, eigene Datenbank wächst nicht). Die Open-Food-Facts-Grenze gilt pro Server-IP für alle Nutzer zusammen – für größere Nutzerzahlen ist ein eigener Datenabzug (Exportdatei) nötig. Die echte Open-Food-Facts-API konnte aus der Testumgebung nicht erreicht werden (Netzwerkregel); getestet ist gegen dokumentiertes Antwortformat.
- Barcode-Scanner: Kameraerkennung ist in der Testumgebung nicht automatisiert prüfbar (keine echte Kamera); getestet sind Erlaubnis-/Fehlerfall und manuelle Eingabe. Ein Test auf echtem iPhone und Android-Gerät steht aus.
- Halteübungen: Es gibt noch keine Stoppuhr im Satz; die Dauer wird eingetragen. Nur Übungen mit `loadMode` im Katalog (Plank, unterstützte Klimmzüge) werden besonders behandelt; der Plan zeigt bei Halteübungen weiter den Wiederholungsbereich aus der Planerstellung.
- Signalton am Pausenende braucht eine vorherige Berührung (Browser-Regel) und ertönt nur, solange die App im Vordergrund ist.
- Wird ein Training offline beendet, erscheinen Rekorde und Empfehlungen erst nach der Übertragung.
- Ein Reload von /workout ohne Netz funktioniert, sobald die Seite einmal online aufgerufen wurde (Service-Worker-Cache).

## Offene Punkte / Blocker
Siehe `docs/DEPENDENCIES.md`: Supabase-Cloud-Projekt (Region EU), Zahlungsanbieter, Garmin-/Google-Zugang, rechtliche Prüfung, Markenprüfung „Spotter".
