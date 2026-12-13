# Audit 3: vollständiger App-Audit, Fehlerbehebung und Qualitätsoptimierung (2026-12-13)

Auftrag: Jasons Spezifikation „Spotter – vollständiger App-Audit, Fehlerbehebung und Qualitätsoptimierung“ (Abschnitte 1–9). Branch `claude/project-thread-ic531q`, keine Datenbankänderung.

**Grundlage der Bewertung:** Alles unten mit „getestet“ wurde im Browser bedient (Playwright, Chromium, 390 × 844 dunkel, 320 × 568 und 1280 × 860) gegen einen Produktions-Build und lokales Supabase, oder in automatisierten Tests ausgeführt. Was nur im Code gelesen wurde, steht ausdrücklich als „Code-Prüfung“ da. Kein echtes iPhone/Android, keine echten Nutzer, kein Live-Lasttest.

Ein Obsidian-Vault existiert im Repository nicht; dieser Bericht ersetzt ihn (Kopie im Projektordner `reports/audit-3/`).

## 1. Vorgehen

1. Bestehende Berichte gelesen (`AUDIT.md`, `docs/FOCUS_AUDIT.md`, `docs/UX_AUDIT_2.md`, `KNOWN_ISSUES.md`), um Bekanntes nicht neu zu „entdecken“.
2. Ausgangslage gemessen: Typecheck, Lint, 638 Unit-Tests, Build auf `main` (0f56b23) grün; **E2E mobil 38 von 66 grün, 28 rot**.
3. Als neuer Nutzer durchgeklickt: Registrierung mit Einladungscode, Bestätigungsmail (lokales Mailpit), Bestätigungslink in einem anderen Browser, Onboarding in 7 Schritten, Heute, Training starten, Sätze erfassen, doppelt tippen, Neuladen mitten im Training, Training beenden (teilweise), Auswertung, Heute/Training/Fortschritt danach, zweites Training starten, offline gehen, als abgebrochen speichern, wieder online, Fortsetzen auf „anderem Gerät“ (leerer Browserspeicher), Ernährung (Suche, Banane, unbekanntes Produkt), Profil, Pläne, Builder, Import, Bibliothek, alle Tabs auf kleinem Handy und Desktop. Dabei Konsolenfehler und HTTP-Fehler protokolliert.
4. Produktions-Fehlerprotokoll (`app_errors`, Vercel Runtime Errors, 7 Tage) und Supabase-Sicherheitshinweise ausgewertet.
5. Behoben, Tests ergänzt, erneut getestet.

## 2. Gefundene Probleme (priorisiert)

| # | Prio | Bereich | Befund (beobachtet) | Ursache |
|---|---|---|---|---|
| 1 | P1 | Heute/Training | Neuer Nutzer am Sonntag: „NOCH OFFEN · Ganzkörper A nachholen · War für Montag geplant“ und „0 von 3 Einheiten“, obwohl der Plan erst Sonntag entstand | Wochenlogik kannte den Planstart nicht; Plantage vor der Erstellung galten als verpasst |
| 2 | P1 | Registrierung | Bestätigungslink in anderem Browser geöffnet (Mail-App → Safari, Registrierung in Homescreen-App): „Der Link ist ungültig oder abgelaufen“, obwohl die Adresse bestätigt wurde | PKCE-Code ohne Code-Verifier im anderen Browser; Fehler wurde pauschal als „ungültig“ gemeldet |
| 3 | P1 | Verlauf | Trainingsverlauf zeigte 19:56 statt 20:56 (Europe/Berlin) | Server (UTC) formatierte ohne Zeitzone; ebenso Detailseite und Übungsverlauf |
| 4 | P1 | Heute | React-Hydrationsfehler #418 bei nicht beendetem Training („Zuletzt …“); in Produktion protokolliert (`app_errors`) | Uhrzeit im Server-Rendering in UTC, im Browser in Ortszeit |
| 5 | P1 | Profil | Konten ohne Freischaltung sahen „Essen fotografieren oder einsprechen (KI)“ mit Einwilligungs-Häkchen und Verweis auf „Mitgliedschaft“, die es nicht gibt | Sichtbarkeit nur an „Anbieter eingerichtet“ gekoppelt, nicht an Freischaltung/Feature-Flag |
| 6 | P1 | Qualität | 28 von 66 E2E-Tests (mobil) rot | Tests nach Designänderungen vom 13.12. nicht angepasst (u. a. erster „…starten“-Knopf auf Training ist jetzt „Freies Training starten“) |
| 7 | P2 | Training | Erstes Training: nach Eingabe von 100 kg im ersten Arbeitssatz blieben die Aufwärmsätze leer | Aufwärmrampe nur beim Anlegen aus Vorwerten berechnet |
| 8 | P2 | Training | Alle Arbeitssätze erledigt, Aufwärmsatz ausgelassen: Fokusrahmen blieb auf dem Aufwärmsatz statt zur nächsten Übung zu springen | `currentSet` zählte offene Aufwärmsätze als offene Übung |
| 9 | P2 | Training | Beenden-Dialog: „wird als teilweise oder vollständig gewertet, je nachdem wie viel vom Plan erledigt ist“ | Ergebnis wurde nicht vorab berechnet |
| 10 | P2 | Training | `/workout` ohne lokales Training zeigte „Kein laufendes Training“, obwohl auf dem Server eins offen war (anderes Gerät, Browserdaten gelöscht) | Seite enthält bewusst keine Nutzerdaten (Offline-Cache) und fragte den Server nicht |
| 11 | P2 | Trainingsseite | Wochenleiste zeigte nur Datumszahlen: keine geplanten oder erledigten Tage, keine erkennbare nächste Einheit | Statusanzeige nur im Kalender-Popover |
| 12 | P2 | Trainingsseite | Teilweise absolviertes Training im Verlauf mit grünem Haken (wie vollständig) | Symbol nur für „abgebrochen“ unterschieden |
| 13 | P2 | Heute | „Einheit wechseln“ führte ins Leere (Sprungmarke `#next-unit` existierte nicht mehr) | Einheitenauswahl beim Redesign entfernt, Link blieb; Komponente `UnitPicker` ungenutzt |
| 14 | P2 | Fortschritt | Im Trainingsbericht „Nächste Woche“ bzw. „Diese Woche“ klappte den Bericht zu | Link ohne Parameter, Bericht ist nur mit Parameter offen |
| 15 | P2 | Training | Übersprungener Tag nur als kleiner Text „diese Woche übersprungen“, auf Heute gar nicht | Status nicht im Badge bzw. Wochenbalken |
| 16 | P3 | Progression | „hol dir in den schwächeren Sätzen eine Wiederholung mehr“ auch wenn alle Sätze gleich waren (Vorbelegung 9/8/8/8) | Fester Text statt Beschreibung der Vorbelegung |
| 17 | P3 | Planeditor | Leerer neuer Plan: rote Fehlermeldung und 12 Muskeln mit „0“ | Prüfung lief ohne Übungen |
| 18 | P3 | Übungssuche | „bizeps“ lieferte „Bizepsdehnung im Sitzen“ unter den ersten fünf | Dehnübungen gleich gewichtet wie Kraftübungen |
| 19 | P3 | Trainingsseite | Doppelte Überschrift „Mein Plan“ → „Dein Plan“ | gewachsene Struktur |

Keine P0-Befunde (Sicherheit, Datenverlust): siehe Abschnitt 6.

## 3. Behoben (Änderungen)

| # | Änderung | Wo | Test |
|---|---|---|---|
| 1 | `trainingState` kennt `planStartedOn` (Erstelldatum des aktiven Plans in Nutzerzeitzone). Tage davor zählen weder als verpasst noch als geplant; ohne Termine in dieser Woche wird Tag 1 angeboten („Geplant ab Montag, du kannst aber direkt starten.“). Ein Training eines früheren Plans macht den Nutzer im neuen Plan nicht „erfahren“ | `src/lib/domain/training/next.ts`, Heute, Training | 6 Unit-Tests, E2E `first-run` |
| 2 | Fehlender Code-Verifier → `/login?error=confirmed`: „Deine E-Mail-Adresse ist bestätigt. Melde dich jetzt mit deinem Passwort an.“ (Passwort-Link: Hinweis auf denselben Browser) | `src/app/auth/callback/route.ts`, `LoginForm` | im Browser getestet (vorher) |
| 3 | Verlauf, Trainingsdetail, Übungsverlauf formatieren in der Zeitzone des Profils | `training/history`, `exercise-history.tsx` | im Browser |
| 4 | `LocalTime` (Formatierung erst nach dem Hydrieren) für „Zuletzt …“ / „Begonnen …“ | `src/components/ui/local-time.tsx`, `start-button.tsx` | Konsole ohne #418 |
| 5 | KI-Abschnitt im Profil nur bei Freischaltung, bestehender Einwilligung (Widerruf) oder Flag `aiFoodLockedEntry`; Verweis auf „Beta-Zugang“ | Profil, `meal-scan-settings.tsx` | im Browser |
| 6 | 21 E2E-Specs an das aktuelle Design angepasst; Helfer `startNextUnit` (Hauptaktion auf Heute) und `unitRow` | `e2e/` | siehe Abschnitt 5 |
| 7 | Aufwärmrampe folgt dem ersten Arbeitssatz, solange die Aufwärmsätze leer sind oder noch den alten Vorschlag tragen; eigene Eingaben bleiben | `session.ts` (`rampWarmups`) | 3 Unit-Tests |
| 8 | Fokus springt weiter, wenn nur ausgelassene Aufwärmsätze offen sind | `currentSet` | 1 Unit-Test |
| 9 | Beenden-Dialog: „Gespeichert wird es als **teilweise absolviert** (z. B. 40 % der geplanten Arbeitssätze, ab 90 % vollständig).“ – dieselbe Statuslogik wie der Server | `workout-screen.tsx` | im Browser |
| 10 | `/workout` fragt online nach offenen Trainings und bietet „Hier fortsetzen“ an | `openSessionsForResume`, `RemoteOpenSessions` | im Browser |
| 11 | Wochenleiste mit Punkt je Tag (Ring = geplant, grün = vollständig, gelb = teilweise) und Badge „Als Nächstes“ an der Einheit | Trainingsseite | E2E `training-status`, `shortcuts` |
| 12 | Statussymbol im Verlauf: Haken / gestrichelter Kreis / Kreuz in Statusfarbe | Trainingsseite | im Browser |
| 13 | „Einheit wechseln“ → `/training#units`; `UnitPicker` entfernt | Heute | E2E `import-regression` |
| 14 | Zeitraum-Links tragen immer `?woche=` – Bericht bleibt offen | `weekly-report.tsx` | E2E `weekly-report` |
| 15 | Badge „Übersprungen“ an der Einheit, „· 1 übersprungen“ im Wochenbalken auf Heute | Training, `today-hero.tsx` | E2E `daily-use` |
| 16 | Begründung nennt die Vorbelegung: „Halte 80 kg und schaffe 9/8/8/8 Wiederholungen (eine mehr in Satz 1).“ | `progression/engine.ts` (`repStepDe`) | 2 Unit-Tests |
| 17 | Leerer Plan: „Füge deinem Trainingstag Übungen hinzu. Danach prüft Spotter …“ statt Fehler + Nullen | `plan-builder.tsx` | im Browser |
| 18 | Dehnübungen bei gleicher Trefferqualität hinter Kraftübungen (direkt gesucht weiterhin gefunden) | `exercises/search.ts` | 3 Unit-Tests |
| 19 | Eine Überschrift „Mein Plan“ (aufklappbar), Plan-Menü direkt an der Planzeile | Trainingsseite | E2E `plan-import` (Teilen) |

## 4. Bewusst nicht geändert
- KI-Coach, KI-Erfassung, Integrationen: per Feature-Flag aus, nur auf Fehler geprüft (Befund 5).
- Kein neues Dashboard, keine Architekturänderung, keine Migration, keine Änderung an Produktionsdaten.
- Trainingsseite ohne großen Startknopf oben (Jasons Redesign vom 13.12.); stattdessen „Als Nächstes“ an der Einheit, Hauptaktion bleibt auf „Heute“.
- Suchreihenfolge bei „rudern“ (Rudern mit Band vor Langhantelrudern): Wortanfang schlägt Wortende; Änderung hätte die Suche breit verschoben.
- „Leaked password protection“, SMTP, Impressum, Backups: Einstellungen bzw. Rechtliches außerhalb des Codes (`KNOWN_ISSUES.md`, `RELEASE_CHECKLIST.md` A).
- Unbekanntes Schema `ai_hq_metrics` im Supabase-Projekt (Sicherheitshinweis „RLS aus“): gehört nicht zu Spotter, nicht angefasst. Jason sollte prüfen, woher es stammt.

## 5. Testergebnisse

| Prüfung | Vorher (`main` 0f56b23) | Nachher (Branch) |
|---|---|---|
| Typecheck, Lint | grün | grün |
| Unit-Tests | 638 grün | **653 grün** (+15: Planstart, Aufwärmrampe, Fokus, Suche, Progressionstext) |
| Integration (lokales Supabase, u. a. RLS aller Tabellen) | nicht gemessen | **71/71 grün** |
| Build | grün | grün |
| E2E mobil (390 × 844) | **38/66 grün, 28 rot** | **66/66 grün** (letzte Läufe: 64/66, die 2 Restfehler behoben und einzeln 10/10 grün) |
| E2E kleines Handy (320 × 568) + Desktop | nicht gemessen | **98/98 grün** |
| Konsolenfehler auf Heute, Training, Builder, Pläne, Bibliothek, Verlauf, Fortschritt, Ernährung, Profil, Workout (neuer Nutzer, Europe/Berlin) | #418 auf Heute bei offenem Training | **keine** |

E2E immer mit `--workers=1`: `beta.spec` schaltet die Einladungspflicht global um; parallel laufende Tests scheitern dann zufällig (bei diesem Audit beobachtet und zuerst für einen Fehler gehalten).

## 6. Datenintegrität und Sicherheit (P0-Prüfung)

Getestet im Browser bzw. gegen die Datenbank:
- Doppeltes Tippen auf „Starten“ legt genau ein Training an.
- Neuladen mitten im Training: alle Sätze bleiben, Fokus stimmt.
- Offline beenden „als abgebrochen“, danach online: in der Datenbank `aborted`, zählt auf Heute nicht als erledigt, Verlauf mit Kreuz.
- Teilweise absolviertes Training: Heute, Training, Verlauf und Fortschritt zeigen denselben Status (zentrale Statuslogik).
- RLS: Integrationstest prüft jede Tabelle im `public`-Schema (71/71 grün).
- Produktion: `admin_*`-Funktionen (SECURITY DEFINER) prüfen `is_app_admin` (Code-Prüfung der Migration). Fehlerprotokoll 7 Tage: nur alte Meldungen (Gemini 404/400 vom 7./10.12., Service-Worker-Meldung „waiting“ vom 12.12. aus älterem Bundle, #418, das hier behoben ist).

Ergebnis: kein Datenverlust, keine Fremddaten sichtbar, kein P0.

## 7. Vorher/Nachher

Screenshots im Projektordner `reports/audit-3/vorher/` und `reports/audit-3/nachher/` (gleicher Ablauf, neuer Nutzer am Sonntag, 390 × 844 dunkel):

| Ablauf | Vorher | Nachher |
|---|---|---|
| Heute nach dem Onboarding (Sonntag) | „Noch offen · Ganzkörper A nachholen · War für Montag geplant“ | „Deine erste Einheit · Ganzkörper A · Geplant ab Montag, du kannst aber direkt starten.“ |
| Trainingsseite | Wochenleiste nur Zahlen, zwei Planüberschriften | Punkte je Tag, „Als Nächstes“ an Ganzkörper A, eine Überschrift „Mein Plan“ |
| Aufwärmen (100 kg im ersten Arbeitssatz) | Aufwärmsätze leer | 50 kg × 8, 75 kg × 3 |
| Beenden-Dialog | „teilweise oder vollständig, je nachdem …“ | „Gespeichert wird es als teilweise absolviert (29 % der geplanten Arbeitssätze, ab 90 % vollständig).“ |
| `/workout` auf zweitem Gerät | „Kein laufendes Training“ | „„Ganzkörper A“ ist noch nicht beendet … Hier fortsetzen“ |
| Profil ohne Freischaltung | KI-Einwilligung + „Mitgliedschaft“ | kein KI-Abschnitt, „Beta-Zugang“ |

## 8. Wettbewerb (Hevy, Strong, Alpha Progression, Yazio)

Einschätzung aus eigener Bedienung von Spotter; die anderen Apps wurden in dieser Runde nicht bedient, der Vergleich stützt sich auf deren öffentlich beschriebene Funktionen.
- **Tracker**: Kernablauf (Satz erfassen mit Vorwerten, Aufwärmsätze, Pausentimer, Offline, Fortsetzen) jetzt auf Augenhöhe mit Hevy/Strong für das Krafttraining. Es fehlen: Scheibenrechner, lb, Distanz-/Cardio-Übungen, Apple-Watch, Fotos/Videos zu Übungen (eigene Piktogramme vorhanden).
- **Planerstellung**: Generator mit nachvollziehbarer Begründung, eigener Builder mit Supersätzen und Import aus anderen Apps. Stärke gegenüber Hevy/Strong (die keinen Generator haben); Alpha Progression bietet mehr Periodisierung (Mesozyklen, geplante Deloads).
- **Progression**: Empfehlung je Übung mit Begründung und Vorbelegung, jetzt präziser formuliert. Vergleichbar mit Alpha Progression im Prinzip, aber ohne Mesozyklusplanung.
- **Ernährung**: ruht laut Strategie; gegenüber Yazio deutlich kleiner (Datenbank, Barcode nur Open Food Facts).

## 9. Verbleibende Schwächen

| Prio | Punkt |
|---|---|
| P1 (extern) | Kein Test auf echtem iPhone/Android (Safari-Tastatur, Homescreen-App, Kamera, Teilen-Menü) |
| P1 (extern) | Impressum/verantwortliche Stelle, eigener SMTP, Backups, „Leaked password protection“ (siehe `RELEASE_CHECKLIST.md` A) |
| P2 | Suchreihenfolge „rudern“ (s. o.); „Milch 1,5“ findet lokal nichts, erst Open Food Facts |
| P2 | Keine Mesozyklen/geplante Entlastungswochen; kein Scheibenrechner, kein lb |
| P2 | Performance in dieser Runde nicht neu gemessen (letzte Messung: TBT 460–530 ms im Labor, `KNOWN_ISSUES.md`) |
| P2 | #418 auf `/training/builder` vom 10.12. im Fehlerprotokoll; in dieser Runde mit Europe/Berlin nicht nachstellbar, Ursache nicht gefunden |
| P3 | Supersätze im Training nur über die bestehenden E2E-Tests geprüft, nicht eigens durchgeklickt |
| P3 | CSP erlaubt `'unsafe-inline'` für Skripte |

## 10. Nicht testbar (mit Grund)

- Echte E-Mail-Zustellung: lokal nur Mailpit; der Cloud-Versand läuft über Supabase-Standard-SMTP, nicht von hier auslösbar ohne echte Postfächer.
- KI-Foto-/Spracherfassung mit Gemini: Schlüssel liegt nur in Vercel, Funktion ist per Flag aus; nur Mock getestet.
- KI-Coach: per Feature-Flag deaktiviert (Strategie vom 07.12.).
- Kamera/Barcode, Vibration, Bildschirm-an, Teilen-Menü: brauchen ein echtes Gerät.
- Live-Seite: aus dieser Umgebung blockiert der Proxy `spotter-ashy.vercel.app`; geprüft wurden Deployment-Status und Fehlerprotokolle über Vercel/Supabase.

## 11. Bewertung (1–10, nach beobachteten Ergebnissen)

„Vorher“ ist der Stand von `main` 0f56b23 bei meinem Durchgang, „Nachher“ dieser Branch. Bewertet wird, was ich bedient bzw. automatisiert geprüft habe; nicht der Vergleich mit Apps, die seit Jahren am Markt sind.

| Bereich | Vorher | Nachher | Begründung |
|---|---|---|---|
| Registrierung, Login, Onboarding | 6,5 | 7,5 | Bestätigungslink im anderen Browser jetzt verständlich; SMTP extern offen |
| Heute | 6 | 7,5 | Neuer Plan nicht mehr „verpasst“, „Einheit wechseln“ funktioniert, Hydrationsfehler weg |
| Planerstellung und -verwaltung | 7 | 7,5 | Leerer Plan ohne Fehlermeldung, eine Planüberschrift; keine Mesozyklen |
| Trainingsmodus | 7 | 8 | Aufwärmrampe, Fokus, Beenden-Dialog mit Ergebnis, Fortsetzen auf anderem Gerät |
| Progression | 7 | 7,5 | Begründung passt zur Vorbelegung; keine Periodisierung |
| Übungsdatenbank und Suche | 7,5 | 8 | Dehnübungen nicht mehr vor Kraftübungen; „rudern“ offen |
| Ernährung | 6,5 | 6,5 | Ruht laut Strategie, nur Stichproben |
| Fortschritt und Berichte | 7 | 7,5 | Bericht bleibt beim Wochenwechsel offen |
| KI-Coach | – | – | deaktiviert |
| Profil und Einstellungen | 6,5 | 7,5 | Kein gesperrter KI-Abschnitt mehr |
| Speichern, Sync, Wiederherstellung | 8 | 8,5 | Offline/Abbruch/Doppeltipp geprüft, Fortsetzen ohne lokalen Speicher |
| Design und Klarheit | 7 | 7,5 | Status in Wochenleiste und Verlauf auf einen Blick |
| Sicherheit | 8 | 8 | unverändert; externe Punkte offen |
| Tests und Qualitätssicherung | 4 | 8 | E2E von 38/66 auf 66/66 mobil, 98/98 weitere Geräte |
| Performance | nicht gemessen | nicht gemessen | keine neue Messung |
