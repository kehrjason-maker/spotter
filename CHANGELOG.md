# Changelog

Alle für Nutzer sichtbaren Änderungen. Datum = Veröffentlichung in Produktion (Europe/Berlin).

## 2026-12-07 – Lesbarkeit, App-Speicher, Datenexport
- Helles Design: grüne Akzente und Warnfarbe etwas dunkler, damit Text überall gut lesbar ist (WCAG AA). Kleinste Schrift 12 px.
- Die installierte App belegt nach vielen Updates nicht mehr immer mehr Speicher.
- App-Kurzbefehle (lange auf das Symbol drücken): Training, Essen eintragen.
- Wochenrückblick: Wochen ohne Training zeigen eine kurze Zeile statt einer Liste voller Nullen.
- Datenexport enthält jetzt auch eigene Übungen, eigene Lebensmittel, eigene Portionen und eingelöste Gutscheine.

## 2026-12-07 – Wochenrückblick
- „Fortschritt“ zeigt einen Wochenrückblick: erledigte Plantage, Arbeitssätze, Sätze je Muskel im Vergleich zum Plan, Ø Kalorien und Protein der erfassten Tage, Gewichtstrend gegenüber der Vorwoche. Frühere Wochen per Pfeil.

## 2026-12-07 – Entlastungswoche und Plan-Begründung je Ziel
- Trainingsseite: Hinweis auf eine Entlastungswoche, wenn die Leistung bei mehreren Übungen zwei Einheiten in Folge sinkt (oder bei schlechter Tagesform im Check-in), mit Begründung und Anleitung.
- Plan-Begründung erklärt jetzt, warum Fettabbau, Rekomposition und „Gewicht halten“ wie Muskelaufbau trainiert werden und dass „Leistungsfähigkeit“ nur das Krafttraining plant.

## 2026-12-07 – Adaptives Kalorienziel
- Nach mindestens zwei Wochen mit Gewicht und vollständig erfasster Ernährung schlägt Spotter eine Anpassung des Kalorienziels vor, mit Begründung. Übernommen wird nur auf Knopfdruck, am selben Tag rückgängig machbar.
- Sicherheitsgrenzen auch hier: höchstens 250 kcal je Schritt, Defizit höchstens 25 % des Verbrauchs, nie unter Grundumsatz.
- Auf der Ernährungsseite steht, warum noch keine Anpassung möglich ist (z. B. zu wenige Wiegungen).

## 2026-12-07 – Eigene Portionen
- Für jedes Lebensmittel eine eigene Portion festlegen, z. B. „1 Scoop = 40 g“ beim Proteinpulver. Gilt nur für das eigene Konto und lässt sich wieder entfernen.
- Beim erneuten Eintragen sind die zuletzt genutzte Portion und Menge vorausgewählt.
- Datenbank: Migration 0012.

## 2026-12-07 – Übungsbibliothek und eigene Übungen
- 891 statt 82 Übungen: 809 zusätzliche Übungen aus der gemeinfreien Free Exercise DB mit deutschen Namen. Bestehende Übungs-IDs bleiben unverändert.
- Übungsbibliothek mit Filtern (Muskelgruppe, Ausstattung, Art) und „Weitere anzeigen“.
- Übungsdetails: englische Original-Anleitung mit Quellenangabe, wo es noch keine geprüfte deutsche gibt; „Ähnliche Übungen“.
- Eigene Übungen anlegen (auch mitten im Training aus der Suche), bearbeiten, entfernen bzw. archivieren.
- Plan-Import ordnet mehr Übungen korrekt zu (z. B. sitzendes Wadenheben, enges Bankdrücken an der Multipresse).
- Datenbank: Migrationen 0010 (Bibliothek) und 0011 (eigene Übungen).

## 2026-12-07 – Premium-UX Runde 3
- Bildschirmtastatur im Training verdeckt keine Eingaben mehr (Android; iOS über Scroll-Abstand).
- Tagebucheintrag löschen ohne Rückfrage, dafür 6 Sekunden „Rückgängig“.
- „Häufig verwendet“ statt „Zuletzt verwendet“ beim Hinzufügen von Lebensmitteln.
- KI-Coach aus der Hauptnavigation entfernt (Hinweis im Profil), Update-Hinweis erscheint nicht während eines Trainings.

## 2026-12-06 – Premium-UX Runden 1 und 2
- Schnellere Seiten (Server in Frankfurt, Diagramme nachgeladen), Überschriften sofort sichtbar.
- „Training nachholen“ auf der Startseite, mehrere Lebensmittel nacheinander eintragen, Vibration beim Abhaken.

Ältere Änderungen: siehe `STATUS.md` (Iterationen „Alltagsnutzung“ 1–8, Plan-Import/-Teilen, Live-Test-Korrekturen).
