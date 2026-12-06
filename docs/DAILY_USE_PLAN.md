# Alltagsnutzung perfektionieren – Analyse und Aufgabenliste

Stand: 06.12.2026 · Grundlage: Auftrag „Phase 2: Trainingsmodus, Ernährungstracking und tägliche Nutzererfahrung perfektionieren".
Arbeitsweise: je Iteration ein Branch, Tests (Typecheck, Lint, Unit, Integration, E2E auf drei Geräten, Build), Live-Schaltung nur mit Freigabe. Datenbankänderungen werden gebündelt und vor dem Einspielen in die Cloud-DB abgefragt.

## Gefundene Schwachstellen (Ist-Zustand)

### Kritisch (Datenintegrität)
1. **Lokale Trainingsdaten sind nicht an den Nutzer gebunden.** Läuft die Sitzung ab und meldet sich auf demselben Gerät ein anderes Konto an, würde ein laufendes Training dem neuen Konto zugeordnet. → Iteration 1.
2. **Kein Fortsetzen auf einem anderen Gerät.** Ein auf dem Handy begonnenes Training ist auf dem Desktop unsichtbar. → Iteration 1.
3. **Supersatz-Gruppen werden nicht synchronisiert** (Spalte existiert, Sync schreibt sie nicht). → Iteration 1b (Migration).

### Funktionslücken Training
- Training pausieren fehlt; Pausentimer lässt sich nicht pausieren; kein akustisches Signal (iOS kann nicht vibrieren).
- Satztyp nicht änderbar (Aufwärm-/Arbeits-/Dropsatz); RPE nicht erfassbar; keine zeitbasierten oder assistierten Übungen; nur kg.
- Alternativvorschläge berücksichtigen Equipment und Einschränkungen des Nutzers nicht.
- Spontane Änderungen lassen sich nicht in den Plan übernehmen.
- Trainingsübersicht zeigt keine Muskelgruppen, Arbeitssätze je Tag, Empfehlungen, Wochenfortschritt; Tage lassen sich nicht überspringen.
- Zusammenfassung ohne trainierte Muskelgruppen, ohne Vergleich zur letzten vergleichbaren Einheit, ohne Check-in.
- Übungsverlauf nur als Liste, ohne Diagramm, Volumen, Häufigkeit.
- Keine individuellen Standardpausen je Übung.

### Ernährung
- Tagebuch, Lebensmittelsuche, Barcode, Portionen, eigene Lebensmittel, Rezepte, Favoriten fehlen vollständig (Schema ist vorbereitet).
- Kalorienziel kann nicht manuell angepasst werden; keine Trainings-/Ruhetag-Ziele.
- Adaptive Anpassung ist als Engine vorhanden, aber ohne Ernährungsdaten nicht nutzbar.

### Startseite / Verknüpfung
- Keine Schnellaktionen für Lebensmittel, Barcode, letzte Mahlzeit.
- Hinweise nur aus Gewichtsdaten; keine Verknüpfung mit Training und Ernährung.

## Iterationen

| # | Inhalt | DB-Änderung |
|---|---|---|
| 1 | Zuverlässigkeit (Nutzerbindung lokaler Daten, Fortsetzen auf anderem Gerät, Konflikterkennung), Timer pausieren + Ton, Satztypen, optionales RPE, Alternativen nach Equipment/Einschränkungen, Trainingsübersicht (Muskeln, Sätze, Woche, nächste Einheit), Zusammenfassung (Muskeln, Vergleich), Übungsverlauf mit Diagramm | nein |
| 1b | Training pausieren (Pausenzeit muss gespeichert werden, sonst widersprüchliche Dauer), Tag überspringen/verschieben, Supersätze, zeitbasierte/assistierte Übungen, Check-in nach dem Training, Standardpausen und Notizen je Übung, Gewichtseinheit kg/lb, Änderungen in den Plan übernehmen | ja, gebündelt |
| 2 | Ernährungstagebuch: Tage, Mahlzeiten, Lebensmittelsuche (Open Food Facts nach Lizenzprüfung + eigene), manuelle Einträge, bearbeiten/verschieben/löschen, kopieren, zuletzt/häufig verwendet | voraussichtlich ja |
| 3 | Barcode-Scanner (iOS Safari, Android Chrome, PWA), Portionen, eigene Lebensmittel, Rezepte mit Snapshots, gespeicherte Mahlzeiten, Favoriten, manuelles Kalorienziel | voraussichtlich ja |
| 4 | Startseite mit Schnellaktionen, Verknüpfung Training/Ernährung (regelbasiert, Beobachtung vs. Erklärung), adaptive Kalorienanpassung mit Bestätigung, Wochenbericht | evtl. |

## UX-Zielwerte (werden gemessen, nicht behauptet)
- Geplantes Training starten: ≤ 2 Interaktionen (heute: 1 auf „Heute", 2 über „Training").
- Vorausgefüllten Satz abschließen: 1 Interaktion (heute erfüllt).
- Laufendes Training nach Neustart wiederherstellen: automatisch (heute erfüllt, gleiches Gerät).

## Ergebnis Iteration 1 (Branch `daily-use-1-reliability`)

Umgesetzt und getestet (154 Unit, 20 Integration, 26 E2E auf Pixel 7 / iPhone SE / Desktop):
- **Kontobindung**: Trainingsdaten liegen je Konto getrennt im Gerätespeicher; der Server lehnt Übertragungen ab, wenn ein anderes Konto angemeldet ist. Onboarding- und Plan-Entwürfe sind ebenfalls kontogebunden und werden beim Abmelden gelöscht. (Beim Test gefunden: Ein Onboarding-Entwurf mit Körperdaten wurde einem anderen Konto auf demselben Gerät angezeigt – behoben.)
- **Gerätewechsel**: Nicht beendete Trainings werden auf „Heute" und „Training" zum Fortsetzen angeboten. Konflikterkennung über den zuletzt bestätigten bzw. gesendeten Stand; auch eine verloren gegangene Bestätigung (Seite während der Übertragung geschlossen) führt nicht zu einem falschen Konflikt.
- Trainingsmodus: Timer anhalten/fortsetzen, Signalton, Überziehungsanzeige, zweizeiliges Timer-Layout auf kleinen Displays; Satztyp-Wechsel; RIR/RPE-Umschaltung.
- Alternativen: neue Domänenfunktion `rankAlternatives` (Zielmuskeln, Bewegungsmuster, Ausstattung, Ausschlüsse, Einschränkungen).
- Übersicht, Zusammenfassung (`sessionFigures`, `compareSessions`) und Übungsdiagramm.

UX-Messung: Geplantes Training starten = 1 Interaktion auf „Heute" und auf „Training" (Karte „Diese Woche"); vorausgefüllten Satz abschließen = 1 Interaktion; Training auf anderem Gerät fortsetzen = 1 Interaktion.

Verschoben nach 1b (Datenbank nötig): Training pausieren, Tag überspringen/verschieben.

## Ergebnis Iteration 2 (Branch `daily-use-2-nutrition`, keine Datenbankänderung)

Open Food Facts – geprüfte Bedingungen (Stand 06.12.2026, offizielle API-Dokumentation): Datenbank ODbL, Inhalte DbCL, Bilder CC BY-SA; Suche max. 10 Anfragen/min, Produktabruf max. 15/min je IP; Suche beim Tippen ausdrücklich unerwünscht; eigener User-Agent erforderlich; keine Gewähr für Richtigkeit. Umsetzung: Suche beim Tippen nur in der eigenen Datenbank, Open Food Facts nur auf Knopfdruck, serverseitige Drosselung (8 Suchen/12 Abrufe pro Minute und Instanz), Quellenhinweis in der Suche, Lizenz am zwischengespeicherten Lebensmittel. Bilder werden nicht übernommen.

Umgesetzt: Tagebuch-Domäne (`diary.ts`, Snapshots, Portionen, fehlende Werte, Kopieren, Zusammenführen), Open-Food-Facts-Abbildung (`off.ts`, nur gelieferte Werte, kJ→kcal, Barcode-Prüfziffer), Server-Aktionen (Suche, Online-Suche, Barcode, Sync), Tagebuch-Seite, Offline-Warteschlange je Konto, Warnung beim Abmelden bei nicht übertragenen Einträgen.

UX-Messung: Zuletzt verwendetes Lebensmittel erneut eintragen = 2 Interaktionen (Hinzufügen, Eintrag); Lebensmittel aus der eigenen Datenbank = 4 (Hinzufügen, tippen, Treffer, Hinzufügen); erstmals aus Open Food Facts = 5.

Offen für Iteration 3: Barcode-Scanner (Kamera), eigene Lebensmittel und Rezepte, gespeicherte Mahlzeiten/Favoriten, manuelles Kalorienziel, Trainings-/Ruhetagsziele.

## Ergebnis Iteration 3 (Branch `daily-use-3-food-tools`, keine Datenbankänderung)

Barcode-Scanner (BarcodeDetector bzw. ZXing 0.2.1, MIT-Lizenz; Bibliothek wird nur bei Bedarf geladen), eigene Lebensmittel inkl. Barcode-Verknüpfung, manuelles Tagesziel mit Sicherheitsgrenzen (`manual-target.ts`). UX: bekanntes Produkt per Scan eintragen = 3 Interaktionen (Hinzufügen, Scannen, Hinzufügen) plus Kamera.

Nächster Block (mit Datenbankänderung, wird vorher abgefragt): Rezepte mit Snapshots, gespeicherte Mahlzeiten/Favoriten, Training pausieren, Tag überspringen/verschieben, Supersätze, Check-in nach dem Training, Standardpausen je Übung.

## Ergebnis Iteration 4 (live, 40904b6, keine Datenbankänderung)

Schnellaktionen auf „Heute" (Essen eintragen, Scannen, letzten Eintrag wiederholen) und Beobachtung Training/Protein. UX: letzte Mahlzeit von „Heute" aus erneut eintragen = 1 Interaktion.

## Ergebnis Iteration 5 (live, b1695ac, Migration 0005)

Umgesetzt und getestet (192 Unit, 27 Integration, 44 E2E auf Pixel 7 / iPhone SE / Desktop):
- **Training pausieren**: `pausedSeconds`/`pausedAt` im Workout-Modell und in `workout_sessions`; Dauer überall aus `activeSeconds` (keine widersprüchlichen Dauern). Beim Beenden während einer Pause wird die Pause abgeschlossen.
- **Tag überspringen/verschieben** (`training_day_overrides`, nur laufende Woche, zurücknehmbar). Neue Domänenfunktionen `weekSchedule`, `dueToday`, `nextSlot`, `weekProgress`. Dabei behoben: „Heute" zählte vollständige Einheiten anders als „Training" (Sitzungen statt Plantage) – jetzt eine Quelle.
- **Gespeicherte Mahlzeiten und Rezepte** mit Snapshots (`collections.ts`); eine Rezeptsumme ist nur bekannt, wenn alle Zutaten den Wert haben (fehlende Werte nie als 0). Speichern in einer Transaktion (`save_food_collection`, RLS, fremde IDs werden abgelehnt).

UX-Messung: gespeicherte Mahlzeit eintragen = 3 Interaktionen (Hinzufügen, Gespeichert, Mahlzeit); Rezeptportion = 4 (plus Portionen); Training pausieren/fortsetzen = je 1; Tag überspringen = 2.

Auslieferung: Migration muss zeitgleich mit dem Merge im Supabase-SQL-Editor eingespielt werden (neuer Code liest die neuen Spalten). Die Migration ist rein additiv; alter Code läuft auch mit der neuen Datenbank weiter, daher zuerst SQL einspielen, dann mergen.

Nächster Block (Datenbankänderung, wird vorher abgefragt): Supersätze, Zeit-/assistierte Übungen, Check-in nach dem Training, Standardpausen und Notizen je Übung, kg/lb, Trainingsänderungen in den Plan übernehmen.

## Ergebnis Iteration 6 (Branch `daily-use-6-training`, Migration 0006)

Umgesetzt und getestet (196 Unit, 29 Integration, 47 E2E auf Pixel 7 / iPhone SE / Desktop): Supersätze im Training (Pause erst nach der Runde), eigene Standardpause und dauerhafte Notiz je Übung, Check-in nach dem Training (Anstrengung, Energie, Beschwerden). UX: Supersatz anlegen = 2 Interaktionen (Menü, Verbinden); Check-in = 3 (Anstrengung, Energie, Speichern).

Auslieferung wie bei Iteration 5: SQL zuerst (additiv, alter Code läuft weiter), dann Merge.

Offen: zeitbasierte/assistierte Übungen, kg/lb, Trainingsänderungen in den Plan übernehmen, Supersätze im Plan-Builder; danach adaptive Kalorienanpassung mit Bestätigung und Wochenbericht.

## Ergebnis Iteration 7 (Branch `daily-use-7-units`, Migration 0007)

Umgesetzt und getestet (210 Unit, 30 Integration, 50 E2E auf Pixel 7 / iPhone SE / Desktop): Halteübungen in Sekunden, unterstützte Übungen mit eigener Progression (Korrektur eines Fehlers: Unterstützung wurde als Last gewertet), einheitliche Satzdarstellung. UX: Haltesatz erfassen = 2 Interaktionen (Sekunden, Abhaken), wie ein normaler Satz.

kg/lb zurückgestellt (Begründung in STATUS.md): würde ohne Umbau der Empfehlungstexte und Steigerungsschritte widersprüchliche Werte zeigen.

Auslieferung wie zuvor: SQL zuerst (additiv), dann Merge.

Offen: Trainingsänderungen in den Plan übernehmen, Supersätze im Plan-Builder, Stoppuhr für Haltesätze, kg/lb; danach adaptive Kalorienanpassung mit Bestätigung und Wochenbericht.

## Ergebnis Iteration 8 (live, 4ae0fab, Migration 0008)

Umgesetzt und getestet (220 Unit, 32 Integration, 53 E2E auf Pixel 7 / iPhone SE / Desktop): Änderungen aus dem Training gezielt als neue Planversion übernehmen, Fortführung von Trainingstagen über Versionen (Woche bleibt stimmig), Supersätze im Plan-Builder, Fehler im Builder („Plan selbst anpassen“ zeigte alten Stand) behoben. UX: Übernahme = 3 Interaktionen (öffnen, ggf. abwählen, übernehmen).

Auslieferung wie zuvor: SQL zuerst (additiv; `create_training_plan` bleibt aufrufkompatibel), dann Merge. Ein paralleler Thread (Plan-Import/-Teilen) baut mit Migration 0009 darauf auf.

Offen: Stoppuhr für Haltesätze, kg/lb; danach adaptive Kalorienanpassung mit Bestätigung, Wochenbericht, Abschlussdokumentation.

## Korrekturen aus dem Live-Test (Branch `live-test-fixes`, keine Datenbankänderung)

Umgesetzt und getestet (233 Unit, 32 Integration, 55 E2E): Plausibilitätsprüfung kcal/Makros, manuelle Einträge bearbeitbar, 61 lokale Grundnahrungsmittel (USDA, CC0) mit Suche ohne Netz, „Manuell eintragen“ direkt in der Suche, Plan-Generator mit Grundabdeckung vor Prioritäts-Extras (Regressionstest 4 × 60 Min. Kraft, Brust/Schultern/Bizeps), Planvorschau vor dem Aktivieren. Details in STATUS.md.
