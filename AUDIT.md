# Spotter – Gesamt-Audit

Stand: 2026-12-07. Grundlage: Code auf `main` (085daad), Testläufe (Unit 328, Integration 43, E2E 70, alle grün), Live-Messungen aus `docs/PREMIUM_UX_AUDIT.md`. Alle Bewertungen sind Einschätzungen aus Code-Durchsicht und Tests, keine Nutzerstudie.

## Ausgangsbewertung (1–10)

| Bereich | Vorher | Nachher | Begründung (vorher) |
|---|---|---|---|
| Training erfassen (Workout-Modus) | 8 | | Schnelle Satz-Erfassung, offline, Pause, Supersätze, Status-Logik (geplant/teilweise/abgebrochen) vorhanden |
| Trainingsplan-Engine | 7 | 8 | Grundmuster abgedeckt, Prioritäten, Zeitbudget; Ziele nur über Wiederholungsbereiche unterschieden, Deload nicht geplant |
| Übungsdatenbank | 4 | 7 | 82 gepflegte Übungen, gut beschrieben, aber zu wenig Auswahl (Kabel-, Maschinen-, Mobility-Varianten fehlen) |
| Eigene Übungen | 1 | 8 | Datenbank erlaubt sie (RLS, `custom_`-IDs), aber keine Oberfläche; unbekannte Übungen zeigen im Training die rohe ID |
| Übungssuche | 6 | 8 | Fuzzy-Suche DE/EN/Synonyme, aber nur über 82 Übungen; kein Filter nach Muskel/Ausstattung |
| Plan-Import/Teilen | 7 | | Alpha Progression, Hevy-API, Text/CSV/JSON, Teilen-Link; Zuordnung hängt an der kleinen Übungsliste |
| Ernährungstagebuch | 7 | | Suche, Barcode, Rezepte, Mahlzeiten, offline; Grunddaten (USDA) lokal |
| Deutsche Produkte/Portionen | 5 | 7 | OFF liefert Portion/Packung; Grunddaten nur mit Gramm; keine typischen Portionen wie „1 Scoop“, „1 Scheibe“ |
| Tracking ohne Kalorienziel | 6 | 7 | Manuelles Ziel möglich, Tagebuch ohne Ziel nicht ausdrücklich geprüft |
| Adaptive Kalorien | 5 | 8 | Berechnung vorhanden (`adaptive.ts`), nur als Beobachtung, keine bestätigbare Anpassung |
| KI-Coach | 1 | | Nicht gebaut; ehrlich als „in Vorbereitung“ markiert |
| Fortschritt/Statistik | 5 | 7 | Gewicht, Übungsverlauf, PRs; Wochenrückblick mit Volumen ist/soll je Muskel, Ernährung, Gewichtstrend; keine Kraftkurven über alle Übungen |
| Design/Konsistenz | 7 | | Tokens, Dark/Light, Sheets; Typo-/Abstandsskala nicht durchgängig geprüft |
| Performance | 8 | | Live-Streams 94–561 ms, LCP ~1,55 s (gedrosselt) |
| Mobile/PWA/Offline | 7 | | Service Worker, Offline-Training, Tastatur-Handling; iOS-Gerät ungeprüft |
| Sicherheit/Datenschutz | 7 | | RLS auf allen Tabellen + Tests, Schlüssel nur serverseitig; Auth-Mails über Standard-SMTP |
| Integrationen (Garmin/Google) | 1 | | Nicht vorhanden, nicht vorgetäuscht |
| Tests | 8 | | Unit/Integration/E2E auf drei Viewports |
| Dokumentation | 6 | | STATUS aktuell, ROADMAP veraltet (Phase 3 als „geplant“, obwohl großteils fertig), kein CHANGELOG |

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
