# Spotter – Gesamt-Audit

> Seit 2026-12-07 abends gilt die kritischere Bestandsaufnahme in `docs/FOCUS_AUDIT.md` (Fokus auf vier Kernbereiche). Die Bewertungen unten waren zu optimistisch.

Stand: 2026-12-07. Ausgangsbewertung auf Grundlage von `main` (085daad), Testläufe (Unit 328, Integration 43, E2E 70, alle grün), Live-Messungen aus `docs/PREMIUM_UX_AUDIT.md`. Alle Bewertungen sind Einschätzungen aus Code-Durchsicht und Tests, keine Nutzerstudie.

## Training First (2026-12-07)

Vorgabe von Jason: Spotter zuerst als herausragenden Trainingstracker. Reihenfolge Trainingsmodus, Planerstellung, Progression (je 10), Übungsdatenbank, Fortschritt (je 9), Ernährung (8), Gesundheitsschnittstellen (6). Keine neuen KI-Funktionen.

### Befunde vorher (priorisiert)
- **P0** Drop-Sätze gingen in Arbeitsgewicht, Rekorde und Progression ein (falsche Berechnung). Ein Tippfehler (z. B. 800 statt 80 kg) wurde zum Rekord.
- **P1** Vorher-Leistung auf dem Handy ausgeblendet. Sync wiederholte nach Fehlern nur im festen Intervall. Prioritäten im Generator ließen Waden und Bauch auf 0 fallen, obwohl Zeit übrig war. Gewichtssteigerung immer erst nach zwei Einheiten, auch bei klarer RIR-Angabe. Kein Trend (schlechter Tag und echter Abfall wurden gleich behandelt).
- **P2** Keine Top-/Back-off-Sätze, keine Aufwärmrampe, keine eigene Gewichtsstufe, Empfehlung erst im Training sichtbar, Einheit nicht wiederholbar, keine Kraftübersicht, keine Ziele, direktes und indirektes Volumen vermischt, gängige Studiogeräte fehlten, Builder ohne Tag duplizieren.
- **P3** Kein Beta-Feedback-Kanal, kein Praxistest-Ablauf.

### Umgesetzt (Runden 1–5, Commits d646ddf, ff4b1fd und Abschluss)
Siehe `CHANGELOG.md` „Training First“. Migration 0013 ist rein additiv (Constraint für Satztypen erweitert, `exercise_preferences.increment_kg`, Tabellen `training_goals` und `beta_feedback` mit RLS, 16 Übungen).

### Interaktionen (gemessen am Code/E2E)
- Geplantes Training starten: 1 Tap auf „Heute“ bzw. „Training“ (Ziel ≤ 2).
- Vorbereiteten Satz abschließen: 1 Tap (Ziel 1). Vorbelegte Werte werden erst mit dem Abhaken gespeichert.

### Bewertung vorher → nachher (1–10)
| Bereich | Vorher | Nachher | Begründung |
|---|---|---|---|
| Trainingsmodus | 7 | 8,5 | Vorher-Spalte mobil, Gewicht übernehmen, Aufwärmrampe, Satztypen-Menü, Tippfehlerschutz |
| Planerstellung | 7 | 8 | Freie Zeit genutzt, Prioritätsvergleich, Tag duplizieren; Drag-and-drop und Plan-Archiv fehlen |
| Progression | 7 | 8,5 | RIR-Steigerung, Verlaufsbewertung, Satztypen sauber getrennt, eigene Stufe, Empfehlung vor dem Training |
| Übungsdatenbank | 7 | 7,5 | 907 statt 891, deutsche Studiogeräte; Bibliotheksübungen weiter nur mit englischer Anleitung |
| Fortschrittsanalyse | 6 | 8 | Kraftentwicklung, Ziele, direkt/indirekt |
| Ernährung | 8 | 8 | Nicht angefasst (Priorität Training) |
| Benutzerfreundlichkeit | 7,5 | 8 | Weniger Tippen im Training, Einheit wiederholen |
| Mobile Nutzung | 7,5 | 8 | Vorher-Spalte auch auf 360 px, auf drei Viewports getestet |
| Geschwindigkeit | 8 | 8 | Keine neuen Abhängigkeiten; Lighthouse nicht neu gemessen (letzte Messung `docs/PREMIUM_UX_AUDIT.md`) |
| Design | 8 | 8 | Bestehendes System genutzt |
| Stabilität | 8 | 8,5 | Sync-Wiederholung mit Backoff, Rückkehr in die App |
| Datenintegrität | 8 | 8,5 | Keine Drop-/Aufwärmsätze in Rekorden, unplausible Rekorde verworfen |
| Gesundheitsschnittstellen | 1 | 1 | Bewusst nicht vorgetäuscht, kein API-Zugang |
| **Durchschnitt** | **6,9** | **7,5** | ohne Gesundheitsschnittstellen 7,4 → 8,1 |

Übungen: 891 → 907. Tests: Unit 362 → 414, Integration 51 → 54, E2E 88 → 94 (drei Viewports).

### Verbleibende Schwächen
- Distanzübungen (Rudergerät, Laufband) und getrennte Erfassung links/rechts bei einseitigen Übungen fehlen.
- Builder: kein Drag-and-drop (Pfeile vorhanden), Pläne nicht duplizier- oder archivierbar, Übungen nur einzeln hinzufügen.
- Stoppuhr für Zeitsätze fehlt (Sekunden werden eingetippt).
- Deutsche Anleitungen nur für 98 Übungen.
- Schwellen der Verlaufsbewertung (±3 %, 4 Einheiten ohne Bestwert, 1,4× Rekordgrenze) sind Produktannahmen, nur mit erzeugten Daten geprüft.
- Kein Test auf iPhone und kein echter Studiobesuch; 14-Tage-Praxistest steht aus (`BETA_FEEDBACK.md`).

### Beta-Readiness
Für einen kleinen privaten Praxistest (Jason und wenige Bekannte) bereit. Für eine offene Beta fehlen weiter eigener SMTP, Rechtstexte/Impressum und mindestens ein iPhone-Test.

### Essen fotografieren (2026-12-07)
- Neu gebaut nach Jasons Vorgabe „AI Meal Scanner“. Architektur, Datenschutz, Kosten und Grenzen in `docs/MEAL_SCAN.md`.
- Befund beim Bau: Die bisherigen Grundlebensmittel (61) reichten für Fotos nicht (keine gegarten Varianten, kaum Getränke/Öle). 96 USDA-Einträge ergänzt, damit die KI Referenzen wählen kann statt Nährwerte zu erfinden.
- Ehrlich offen: Genauigkeit, echte Antwortzeit und echte Kosten sind nicht gemessen (kein Anbieter-Schlüssel, keine gewogenen Testmahlzeiten). Messweg: `pnpm meal-scan:eval`.

## Ausgangsbewertung (1–10)

| Bereich | Vorher | Nachher | Begründung (vorher) |
|---|---|---|---|
| Training erfassen (Workout-Modus) | 8 | 8 | Schnelle Satz-Erfassung, offline, Pause, Supersätze, Status-Logik (geplant/teilweise/abgebrochen) vorhanden |
| Trainingsplan-Engine | 7 | 8 | Grundmuster abgedeckt, Prioritäten, Zeitbudget; Ziele nur über Wiederholungsbereiche unterschieden, Deload nicht geplant |
| Übungsdatenbank | 4 | 7 | 82 gepflegte Übungen, gut beschrieben, aber zu wenig Auswahl (Kabel-, Maschinen-, Mobility-Varianten fehlen) |
| Eigene Übungen | 1 | 8 | Datenbank erlaubt sie (RLS, `custom_`-IDs), aber keine Oberfläche; unbekannte Übungen zeigen im Training die rohe ID |
| Übungssuche | 6 | 8 | Fuzzy-Suche DE/EN/Synonyme, aber nur über 82 Übungen; kein Filter nach Muskel/Ausstattung |
| Plan-Import/Teilen | 7 | 8 | Alpha Progression, Hevy-API, Text/CSV/JSON, Teilen-Link; Zuordnung hängt an der kleinen Übungsliste |
| Ernährungstagebuch | 7 | 8 | Suche, Barcode, Rezepte, Mahlzeiten, offline; Grunddaten (USDA) lokal |
| Deutsche Produkte/Portionen | 5 | 7 | OFF liefert Portion/Packung; Grunddaten nur mit Gramm; keine typischen Portionen wie „1 Scoop“, „1 Scheibe“ |
| Tracking ohne Kalorienziel | 6 | 7 | Manuelles Ziel möglich, Tagebuch ohne Ziel nicht ausdrücklich geprüft |
| Adaptive Kalorien | 5 | 8 | Berechnung vorhanden (`adaptive.ts`), nur als Beobachtung, keine bestätigbare Anpassung |
| KI-Coach | 1 | 1 | Nicht gebaut; ehrlich als „in Vorbereitung“ markiert |
| Fortschritt/Statistik | 5 | 7 | Gewicht, Übungsverlauf, PRs; Wochenrückblick mit Volumen ist/soll je Muskel, Ernährung, Gewichtstrend; keine Kraftkurven über alle Übungen |
| Design/Konsistenz | 7 | 8 | Tokens, Dark/Light, Sheets; Kontrast beider Themes nachgerechnet (AA), Mindestschrift 12 px |
| Performance | 8 | 8 | Live-Streams 94–561 ms, LCP ~1,55 s (gedrosselt) |
| Mobile/PWA/Offline | 7 | 8 | Service Worker mit begrenztem Cache, Offline-Training, Tastatur-Handling, Kurzbefehle; iOS-Gerät ungeprüft |
| Sicherheit/Datenschutz | 7 | 8 | RLS auf allen Tabellen + Tests, alle Server-Aktionen mit Anmeldeprüfung, vollständiger Datenexport; Auth-Mails über Standard-SMTP, Rechtstexte ungeprüft |
| Integrationen (Garmin/Google) | 1 | 1 | Nicht vorhanden, nicht vorgetäuscht |
| Tests | 8 | 9 | Unit/Integration/E2E auf drei Viewports |
| Dokumentation | 6 | 8 | STATUS aktuell, ROADMAP veraltet (Phase 3 als „geplant“, obwohl großteils fertig), kein CHANGELOG |

## Abschlussbewertung (Stand 2026-12-07, nach Runde 6)

Durchschnitt über 19 Bereiche: vorher 5,6, nachher 7,1. Ohne die zwei nicht gebauten Bereiche (KI-Coach, Integrationen): vorher 6,1, nachher 7,8.

Kurz je Bereich, was sich geändert hat:
- Unverändert 8: Workout-Modus (in dieser Überarbeitung nicht angefasst, außer eigene Übungen direkt aus der Suche) und Performance (nicht neu gemessen, keine schweren Abhängigkeiten dazugekommen; Bibliothek wird je Seite nachgeladen).
- Unverändert 1: KI-Coach und Integrationen. Bewusst nicht vorgetäuscht: Coach-Tab entfernt; Garmin/Google brauchen echten API-Zugang (offen bei Jason).
- Import 7→8: Zuordnung profitiert von der großen Bibliothek und den neuen Regeln für Varianten.
- Ernährung 7→8: eigene Portionen, „Häufig verwendet“, zuletzt genutzte Menge vorausgewählt, adaptives Ziel.
- Tests 8→9: 362 Unit-, 51 Integrations-, 88 E2E-Tests (drei Viewports), alle grün.
- Dokumentation 6→8: AUDIT, CHANGELOG, STATUS und ROADMAP aktuell; jede Runde mit Befund, Änderung und Grenzen.

## Nicht getestet oder nur eingeschränkt geprüft
- iPhone/iPad (Safari, installierte PWA, Tastatur, Kamera-Scan): kein Gerät verfügbar. Android-Kamera-Scan hat Jason bestätigt.
- Open Food Facts live: aus der Cloud-Umgebung gesperrt, nur gegen eine Nachbildung getestet; auf Jasons Gerät funktioniert der Scan.
- Screenreader auf echtem Gerät (VoiceOver/TalkBack): nur Rollen und Beschriftungen im Code und über Playwright-Rollen geprüft.
- Adaptives Kalorienziel mit echten Langzeitdaten: nur mit erzeugten 28-Tage-Daten und Unit-Tests geprüft.
- Entlastungs-Hinweis mit echten Trainingsverläufen: nur mit erzeugten Daten geprüft; Schwellen sind Fachannahmen.
- Wochenrückblick nach Planwechsel: vergleicht ältere Wochen mit dem aktuell aktiven Plan.
- Lighthouse nach den Runden 1–6 nicht neu gemessen (letzte Messung siehe `docs/PREMIUM_UX_AUDIT.md`).
- Bibliotheksübungen: Muskel- und Bewegungszuordnung regelbasiert, nur stichprobenartig geprüft; Anleitungen nur englisch.
- E-Mail-Versand (Registrierung, Passwort): Supabase-Standard-SMTP mit sehr niedrigem Limit; eigener SMTP fehlt.
- Rechtstexte und Impressum: ungeprüfte Entwürfe.

## Wiederaufnahme
- Code-Stand: `main`, jede Runde ein Commit, jeweils live. Cloud-Datenbank hat die Migrationen 0001–0012; die nächste ist 0013.
- Nächste sinnvolle Schritte (nach Nutzen): deutsche Anleitungen für die meistgenutzten Bibliotheksübungen, Stoppuhr für Zeitsätze, kg/lb, Wasser-Tracking, Kraftkurven über mehrere Übungen, KI-Coach (Phase 4; braucht Entscheidung zu Anbieter und Kosten).

## Befunde nach Priorität

P0 = falsch/blockiert Kernnutzung, P1 = deutlicher Mangel, P2 = spürbare Verbesserung, P3 = Feinschliff.

### P0
- Keine. Keine bekannten Fehler, die Training oder Ernährung verhindern.
- Extern (nicht im Code lösbar): Auth-Mails laufen über den Standard-SMTP von Supabase mit sehr niedrigem Limit. Vor einer öffentlichen Beta braucht es eigenen SMTP (offen bei Jason).

### P1
1. Übungsdatenbank zu klein (82). Ziel 800–1500 echte Übungen aus legaler Quelle, bestehende IDs bleiben.
2. Eigene Übungen fehlen in der Oberfläche; im Training würde eine unbekannte Übung als ID angezeigt.
3. Übungssuche ohne Filter (Muskel, Ausstattung) – bei 900 Übungen nötig.
4. ROADMAP veraltet, CHANGELOG fehlt.
5. Grunddaten-Lebensmittel ohne typische Portionen; keine Proteinpulver-/Sportprodukte mit Portion „1 Scoop“.

### P2
1. Engine: Ziele (Kraft, Hypertrophie, Kraftausdauer, Fettabbau, Recomp, Powerbuilding) je Ziel prüfen; Deload-Hinweis.
2. Adaptive Kalorien als bestätigbarer Vorschlag statt nur Beobachtung.
3. Wochenbericht / Volumen ist vs. soll.
4. Typografie- und Kontrastprüfung über alle Seiten.
5. Timer für Zeitsätze.

### P3
1. kg/lb-Umschaltung.
2. Übungsbilder.
3. iOS-Standalone Safe Areas auf echtem Gerät prüfen.

## Arbeitsreihenfolge
1. Übungsdatenbank + Suche mit Filtern + eigene Übungen (P1.1–P1.3)
2. Ernährung: Portionen und Proteinprodukte, Tracking ohne Ziel (P1.5)
3. Engine-Review je Ziel (P2.1)
4. Doku (P1.4) laufend
5. P2/P3 nach verbleibender Zeit

## Verlauf

### Runde 1 – Übungsbibliothek und eigene Übungen (P1.1–P1.3, erledigt)
- 891 Übungen (82 gepflegt + 809 Free Exercise DB, gemeinfrei), deutsche Namen, IDs unverändert, 71 Dubletten zugeordnet.
- Bibliothek mit Filtern, Pagination; Detailseite mit englischem Original und Quelle statt erfundener Übersetzung.
- Eigene Übungen inkl. Offline-Nutzung im Training, serverseitiger Besitzprüfung und Archivierung.
- Import-Zuordnung bevorzugt gepflegte Übungen; neue Tests sichern frühere Fehlzuordnungen ab.
- Bundle: Bibliothek (~34 KB gzip) lädt nur auf Trainings- und Übungsseiten, nicht auf Heute/Ernährung/Fortschritt.
- Offen daraus: deutsche Anleitungen für Bibliotheksübungen; Übungsbilder (Quelle hat gemeinfreie Fotos, bewusst noch nicht eingebunden).

### Runde 2 – Eigene Portionen (P1.5, erledigt)
- Korrektur zum Ausgangsbefund: Die lokalen Grunddaten hatten bereits typische Portionen (USDA-Gewichte, als geschätzt markiert). Es fehlte die Möglichkeit, eigene Portionen für beliebige Produkte festzulegen.
- Eigene Portion je Lebensmittel („1 Scoop = 40 g“), auch für Open-Food-Facts-Treffer und Grunddaten ohne eigene Datenbankzeile; nur für das eigene Konto (Migration 0012, RLS, Integrationstest).
- Beim erneuten Eintragen ist die zuletzt genutzte Portion und Menge vorausgewählt, auch innerhalb derselben Sitzung.
- Bewusst nicht gemacht: generische Proteinpulver-Nährwerte. Sie unterscheiden sich je Produkt stark; Barcode-Scan oder eigenes Lebensmittel liefern echte Werte.
- Tracking ohne Kalorienziel: Code geprüft, das Tagebuch zeigt ohne Ziel nur Summen ohne Balken und „Noch … kcal“. Kein eigener E2E-Test.

### Runde 3 – Adaptive Kalorien als bestätigbarer Vorschlag (P2.2, erledigt)
- Befund: Die Schätzung (`adaptive.ts`) war getestet, aber nirgends angebunden; der Text auf der Ernährungsseite versprach Vorschläge, die es nicht gab.
- Jetzt: Auswertung der letzten 28 Tage (bis gestern). Ein Tag zählt nur als erfasst, wenn mindestens 60 % des Ziels eingetragen sind und kein Eintrag ohne Kalorien ist. Mindestens 14 Tage, 80 % erfasst, 8 Wiegungen.
- Vorschlag ab 100 kcal Abweichung, je Schritt höchstens 250 kcal, mit Begründung (Ø-Aufnahme, Gewichtstrend, geschätzter Verbrauch). Gespeichert wird erst nach „Übernehmen“; am selben Tag rückgängig machbar; Historie bleibt erhalten.
- Neu: dieselben Sicherheitsgrenzen wie beim berechneten Ziel (Defizit höchstens 25 % des geschätzten Verbrauchs, nie unter Grundumsatz). Vorher prüfte die Schätzung nur den Grundumsatz.
- Kein Vorschlag bei selbst festgelegtem Ziel und frühestens 7 Tage nach der letzten Zieländerung.

### Runde 4 – Engine je Ziel und Entlastungswoche (P2.1, erledigt)
- Geprüft mit allen 7 Zielen × 3 Erfahrungsstufen (Generator-Ausgaben verglichen): Kraft und Powerbuilding nutzen schwere Hauptübungen (3–5 bzw. 4–6 Wdh.), Hypertrophie 6–10/10–15/12–20, allgemeine Fitness 8–12 mit etwa 20 % weniger Volumen. Keine blockierenden Fehler, Zeitbudget eingehalten.
- Befund: Fettabbau, Rekomposition und „Gewicht halten“ ergeben bewusst denselben Plan wie Muskelaufbau; das war fachlich vertretbar, aber nicht erklärt. Jetzt erklärt die Plan-Begründung den Grund je Ziel; bei „Leistungsfähigkeit“ steht ehrlich, dass Ausdauer-/Sporttraining nicht geplant wird. Engine-Version 1.1.1.
- Befund: Die Entlastungs-Bewertung (`assessFatigue`) war getestet, aber nirgends angebunden. Jetzt: Auswertung der abgeschlossenen Einheiten der letzten 6 Wochen (geschätztes 1RM je Übung) plus Tagesform aus dem Check-in; Hinweis auf der Trainingsseite nur bei nachlassender Leistung, mit Begründung und Anleitung. Keine automatische Planänderung.
- Nicht gemacht: eigenes Ziel „Kraftausdauer“ (wäre eine neue Zielart mit Onboarding-Änderung); eigene Deload-Woche im Plan (Hinweis reicht vorerst).

### Runde 5 – Wochenrückblick (P2.3, erledigt)
- Neu auf „Fortschritt“: Wochenrückblick für die letzte abgeschlossene Woche, frühere Wochen und die laufende Woche per Pfeil. Inhalt: erledigte Plantage, zusätzliche Einheiten, übersprungene Tage, Arbeitssätze, effektive Sätze je Muskel gegen das Wochenvolumen des aktiven Plans (Hilfsmuskeln halb, wie im Planvolumen), Ø kcal und Protein über erfasste Tage gegen das damals gültige Ziel, Gewichtstrend gegenüber der Vorwoche.
- Ehrlichkeit: Tage mit Einträgen ohne Kalorienangabe zählen nicht in den Schnitt und werden genannt; ohne Messung in der Vorwoche keine Gewichtsänderung; ohne Plan nur Ist-Werte.
- Befund behoben: Hinweis „Kraftentwicklung … erscheinen hier, sobald du Workouts trackst“ versprach eine Funktion, die es nicht gibt. Ersetzt durch Verweis auf Trainingsverlauf und Übungsansicht.
- Grenze: Plan-Vergleich nutzt den aktuell aktiven Plan, auch für ältere Wochen (Planwechsel mitten im Zeitraum verzerrt den Vergleich).

### Runde 6 – Kontrast, PWA, Sicherheit (P2.4, erledigt)
- Kontrast nachgerechnet (WCAG 2.x) für alle Textfarben auf allen Flächen beider Themes. Befund: Light `--primary` 3,6–4,1:1 und weißer Text auf grünen Knöpfen 4,1:1, Light `--warning` auf `--surface-2` 4,3:1, also unter AA. Jetzt `--primary` #26772d (≥4,8:1, Knopftext 5,6:1) und `--warning` #92580a (≥5,0:1). Dark war bereits überall ≥4,8:1.
- Kleinste Schrift von 11 auf 12 px (Ausnahmen: Tab-Leiste, Spaltenköpfe im Training). Design-System-Doku aktualisiert (auch: Tab-Leiste hat 4 statt 5 Bereiche).
- PWA: Der statische Cache des Service Workers wuchs mit jedem Update unbegrenzt (alte Build-Dateien blieben liegen). Jetzt begrenzt auf 250 Einträge, älteste zuerst; Cache-Version v3 räumt alte Bestände einmalig. Manifest-Kurzbefehle „Training“ und „Essen eintragen“ ergänzt.
- Sicherheit: Alle Server-Aktionen geprüft (jede exportierte Aktion prüft die Anmeldung, außer Anmelden/Registrieren/Abmelden und dem Löschen eines Cookies). API-Routen prüfen die Sitzung, RLS liefert nur eigene Zeilen. CSP, HSTS, X-Frame-Options vorhanden.
- Datenschutz-Befund behoben: Der Datenexport (Art. 20 DSGVO) enthielt eigene Übungen, eigene Lebensmittel, eigene Portionen, Coach-Empfehlungen und Gutschein-Einlösungen nicht. Jetzt enthalten; bei Übungen und Lebensmitteln nur die eigenen, nicht der Katalog.
- Offen: iOS-Gerätetest (Safari-PWA), Prüfung mit Screenreader auf echtem Gerät.
