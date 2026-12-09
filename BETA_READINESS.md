# Beta-Readiness – Release-Kandidat 0.9.0-beta.1

Stand: 2026-12-08. Alle Aussagen beruhen auf Tests und Beobachtung in Chromium mit emulierten Geräten (390 × 844, iPhone-SE-Größe, Desktop). **Kein Test auf echtem iPhone oder Android, keine Nutzerstudie, keine Real-User-Messung.** Bewertungen sind eigene Einschätzungen und bewusst vorsichtig.

## Empfehlung: **CONDITIONAL GO**

Die App ist technisch bereit für eine kleine geschlossene Beta. Der Start mit echten Testern hängt an externen Voraussetzungen, die Code nicht lösen kann (Details `RELEASE_CHECKLIST.md`, Abschnitt A):

1. **Rechtstexte:** verantwortliche Stelle, Impressum und Kontakt ergänzen, fachlich prüfen lassen (A1–A3). Ohne diese Angaben keine Einladungen.
2. **Backups:** Supabase Free hat keine automatischen Backups. Pro-Plan oder regelmäßiger `supabase db dump` vor dem ersten Tester (A5).
3. **E-Mail-Versand:** eigenen SMTP-Anbieter in Supabase Auth eintragen; der Standardversand ist nur für Tests gedacht (A4).
4. **Gerätetest:** einmal Registrierung → Onboarding → Training auf einem echten iPhone (Safari + Homescreen) und Android (A10).
5. **Leaked password protection** im Supabase-Dashboard einschalten (A6).

**Empfohlene Testerzahl:** zuerst **5–8** Personen für 1–2 Wochen (bekannte Personen, die regelmäßig trainieren). Wenn in dieser Zeit kein P0/P1 auftritt und Bestätigungsmails ankommen, auf bis zu 20 erweitern (Grenze in `/admin` einstellbar, aktuell 20).

## Was in diesem Release dazukam

| Bereich | Umsetzung |
|---|---|
| Zugang | Einladungscodes (Migration 0020), Höchstzahl aktiver Tester, Prüfung im Datenbank-Trigger (greift auch bei direktem Auth-API-Aufruf), Beta-Konten gekennzeichnet (`beta_members.source`), Test-/Supportkonten über `app_metadata.beta_bypass` |
| Verwaltung | `/admin` (nur `app_admins`): Registrierung öffnen/schließen, Codes erzeugen/deaktivieren, Kennzahlen, Feedback mit Status und CSV-Export, technische Fehler |
| Feedback | Eigene Seite „Feedback geben“: 7 Kategorien, kurze + ausführliche Beschreibung, Bereich, optional Screenshot (privat gespeichert), Technik-Infos nur mit Häkchen, App-Version, 20/Stunde |
| Fehlerüberwachung | Client- und Serverfehler bereinigt (E-Mails, Zahlenfolgen, URLs entfernt), ohne Nutzer-ID, 90 Tage; Sync-Fehler/-Konflikte und langsame Übertragung werden gezählt (`docs/MONITORING.md`) |
| Kennzahlen | Registrierung → Bestätigung → Onboarding → Plan → erstes/gespeichertes Training → Ernährung → Feedback; D1/D7/D14, aktiv in 7 Tagen, Trainings nach Status. Nur Summen, ohne Admin-/Testkonten |
| Erster Start | Nach dem Onboarding steht die erste Einheit bereit (vorher an Nicht-Trainingstagen „Ruhetag“). „Ohne Plan starten“ im Onboarding; ohne Plan drei Wege: erstellen lassen, importieren, selbst bauen |
| Feature Flags | KI-Coach aus; KI-Erfassung (Foto/Sprache) ohne Freischaltcode ausgeblendet (`aiFoodLockedEntry`), mit Code als „Experimentell“ gekennzeichnet |
| Rechtliches | Datenschutz und Bedingungen um Beta-Daten (Einladung, Feedback, Fehlerberichte, Nutzungsstatistik) ergänzt; offene Pflichtangaben sichtbar markiert statt erfunden. Keine Aussage „DSGVO-konform“ |
| Doku | `RELEASE_CHECKLIST.md`, `BETA_TEST_GUIDE.md`, `KNOWN_ISSUES.md`, `docs/MONITORING.md`, CHANGELOG, README, ROADMAP, CLAUDE.md |

## Funktionsstatus für Tester

| Verfügbar | Experimentell (sichtbar markiert) | Nicht verfügbar (ausgeblendet oder ehrlich benannt) |
|---|---|---|
| Registrierung mit Einladung, Onboarding, Plan-Generator, eigener Plan-Builder, Plan-Import (Text/Datei/Link), Planbibliothek | KI-Foto- und Spracherfassung von Mahlzeiten (nur mit Freischaltcode) | KI-Coach (Flag aus) |
| Trainingsmodus offline-fähig, Pausentimer, Rekorde, Progression mit Begründung | | Garmin, Apple Health, Google Fit (nicht angebunden) |
| Verlauf, Fortschritt, Übungsverlauf, Teilen als Bild | | Zahlungen/Abos (keine Paywall in der Beta) |
| Ernährung: Suche (Open Food Facts), Barcode, eigene Lebensmittel, Ziele | | Newsletter-Versand (nur Einwilligung gespeichert) |
| Gewicht, Datenexport, Konto löschen, Feedback | | Übungsbilder/-videos |

## Pre-Beta-Audit (Auszug, Priorität)

| Prio | Befund | Status |
|---|---|---|
| P0 | Registrierung offen für jeden, keine Begrenzung | ✅ Einladungscodes + Höchstzahl, serverseitig |
| P0 | Feedback nur einzeilig, keine Auswertung für Jason | ✅ neue Feedbackseite, `/admin`, CSV |
| P0 | Keine Sicht auf Fehler bei Testern | ✅ bereinigte Fehlerberichte + Übersicht |
| P1 | Nach dem Onboarding an Nicht-Trainingstagen „Ruhetag“ – neuer Nutzer kann scheinbar nicht trainieren | ✅ erste Einheit sofort startbar (Unit + E2E) |
| P1 | Onboarding erzwang einen generierten Plan | ✅ „Ohne Plan starten“ |
| P1 | Gesperrte KI-Knöpfe wirkten wie Funktionen | ✅ ausgeblendet ohne Code |
| P1 | Advisors: `set_updated_at` mit veränderlichem search_path, `rls_auto_enable` öffentlich ausführbar | ✅ behoben (Migration 0020) |
| P1 | Rechtstexte ohne Betreiber, Behauptung „mehrfach gesichert“ | ✅ Behauptung entfernt; Betreiberangaben bleiben **offen (Jason)** |
| P2 | Kein Versionsstand sichtbar | ✅ Version im Profil, in Feedback und Fehlerberichten |
| P2 | RLS-Policies nicht systematisch geprüft | ✅ Integrationstest prüft, dass jede schreibende Policy an `auth.uid()` gebunden ist |
| P2/P3 | Weitere offene Punkte | siehe `KNOWN_ISSUES.md` |

## Sicherheit (geprüft)

- RLS auf allen `public`-Tabellen (Integrationstest), Policy-Audit: nur `data_sources` und `muscle_groups` lesbar ohne Kontobezug (Stammdaten).
- Konto-Isolation mit mehreren Konten: Feedback, Screenshots (Storage-Ordner je Konto), Beta-Mitgliedschaft, Admin-Funktionen (`forbidden` für Nicht-Admins) – `tests/integration/beta-access.test.ts`.
- Einladungscode, Zähler, Admin-Rolle und Fehlertabelle sind vom Client nicht schreibbar.
- Telemetrie-Endpunkt: Größenlimit 4 KB, Schema-Prüfung, 60 Meldungen/Gerät/Stunde, antwortet immer 204.
- CSV-Export schützt vor Formel-Injektion; Admin-Ansichten zeigen keine E-Mail-Adressen (Kurzkennung statt Konto).
- Offen: CSP mit `'unsafe-inline'` für Skripte (P3).

## Tests (2026-12-08, Branch `claude/project-thread-80y28i`)

| Prüfung | Ergebnis |
|---|---|
| Typecheck, Lint | ✅ ohne Fehler |
| Unit (Vitest) | ✅ 578/578 |
| Integration (lokale Supabase, frisches `db reset`) | ✅ 71/71, inkl. 9 neue Beta-Tests und Policy-Audit |
| E2E (Playwright: Handy, kleines Handy, Desktop) | ✅ 137 Tests im Gesamtlauf; 3 Fehlschläge (2 veraltete Texterwartungen, 1 nicht deterministischer Test) behoben und erneut grün; Foto/Sprache mit Mock-Anbieter 10/10 |
| Produktions-Build | ✅ |
| Cloud-Migration 0020 | ✅ angewendet und geprüft (3 bestehende Konten als `existing` übernommen, Bucket + 3 Policies, RLS auf `app_errors`) |

Neue E2E-Abläufe: Registrierung mit Code, Feedback mit Screenshot, Fehlerbereinigung, Admin-Sperre für Nicht-Admins, erster Start ohne „Ruhetag“, „Ohne Plan starten“.

## Performance (Labor)

Lighthouse 13 mobil mit echter Drosselung (`scripts/perf/lighthouse.sh`, `THROTTLE=devtools`: Slow 4G, 4× CPU), Median aus 3 Läufen, lokaler Produktions-Build gegen lokale Supabase, angemeldeter Messnutzer mit frischem Plan. **Direkter Vergleich am selben Abend:** Stand vor diesem Release (`a866c9f`, Port 3001) und Release-Kandidat (Port 3000), nacheinander gemessen.

| Seite | LCP vorher → nachher | TBT vorher → nachher | CLS | JS übertragen vorher → nachher |
|---|---|---|---|---|
| /today | 1,62 s → 1,60 s | 532 → 510 ms | 0 → 0 | 295 → 298 KB |
| /training | 1,66 s → 1,63 s | 526 → 512 ms | 0 → 0 | 298 → 300 KB |
| /nutrition | 1,59 s → 1,60 s | 485 → 459 ms | 0 → 0 | 337 → 340 KB |

Einzellauf des Kandidaten zusätzlich: /welcome LCP 1,59 s, TBT 238 ms; /progress LCP 1,59 s, TBT 470 ms.

Einordnung:
- **LCP < 2,5 s und CLS < 0,1 erfüllt**, Unterschiede liegen im Rauschen. Das Release kostet etwa 3 KB JavaScript (Fehler-Listener, Tageszähler) und keine messbare Zeit.
- TBT liegt in beiden Ständen höher als bei der Messung vom 07.12. (UX_AUDIT_2: 235–355 ms). Da der Vorher-Stand heute ebenso hoch misst, kommt das nicht aus diesem Release; Ursache (Messumgebung oder Änderungen vom 08.12.) ist nicht untersucht. **Offen (P2).**
- **INP** lässt sich mit Lighthouse-Navigation nicht messen; TBT ist nur eine Ersatzgröße.
- **Tabwechsel:** zuletzt gemessen 08.12. (`docs/TABWECHSEL.md`): erneut besuchte Tabs 70 ms (Median, Chromium, iPhone-Viewport). In diesem Release nicht neu gemessen; die Tab-Caches wurden nicht verändert.
- Keine Real-User-Werte, kein echtes Gerät. Rohdaten: `/mnt/project-files/reports/closed-beta/`.

## Bewertung (1–10)

„Vorher“ = Stand nach UX-Audit 2 und Tabwechsel-Runde (07./08.12.), „Nachher“ = dieser Kandidat. Bewertet nach beobachtetem Verhalten, nicht nach Funktionsumfang.

| Bereich | Vorher | Nachher | Begründung |
|---|---|---|---|
| Registrierung | 6 | 7,5 | Einladungscode mit verständlichen Fehlermeldungen, Code aus Link vorausgefüllt. Abzug: Standard-SMTP, Code wird auch ohne Bestätigung verbraucht |
| Onboarding | 6,5 | 7,5 | Kein Planzwang mehr, erste Einheit sofort startbar. Abzug: 7 Schritte sind für reine Trainingsnutzer lang |
| Trainingsmodus | 8 | 8 | Unverändert stabil (offline, idempotent); jetzt mit Sync-Fehlermeldungen. Abzug: kein Scheibenrechner, nicht auf echtem Gerät getestet |
| Trainingsplanerstellung | 7 | 7 | Unverändert; Generator regelbasiert, Schwellen nicht mit echten Verläufen validiert |
| Progression | 7 | 7 | Unverändert; nachvollziehbare Begründungen, keine Mesozyklen/Deload-Planung |
| Übungsdatenbank | 6,5 | 6,5 | Unverändert; keine Bilder, Bibliotheksübungen englisch |
| Fortschrittsanalyse | 7 | 7 | Unverändert |
| Ernährungstracking | 6,5 | 6,5 | Unverändert; KI-Teile sauberer abgegrenzt |
| Benutzerfreundlichkeit | 7 | 7,5 | Kein leerer/irreführender Start, Feedback leicht erreichbar |
| Design | 7,5 | 7,5 | Unverändert |
| Mobile Bedienbarkeit | 7 | 7 | Emuliert gut; echtes Gerät fehlt |
| Performance | 7,5 | 7,5 | Laborwerte im Ziel; keine Real-User-Daten |
| Stabilität | 7 | 8 | Fehler werden jetzt sichtbar (Client, Server, Sync); volle Testrunde grün |
| Sicherheit | 7 | 8 | Zugang serverseitig, Policy-Audit, Advisor-Befunde behoben. Abzug: CSP, Leaked-Password-Schutz aus |
| Datenintegrität | 7,5 | 7,5 | Keine destruktiven Änderungen; Abzug: keine Backups auf Free |
| Beta-Readiness | 3 | 7 | Zugang, Feedback, Monitoring, Kennzahlen, Doku vorhanden. Abzug: Rechtliches, Backups, SMTP offen |
| Gesamtqualität | 6,5 | 7,5 | Solide Basis für 5–8 Tester; die offenen Punkte sind extern |
