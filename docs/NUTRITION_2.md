# Ernährung 2.0

Stand: 17.12.2026 · Auftrag: „Masterprompt – Spotter Ernährung 2.0“ (Jason, 17.12.) · Migration `20261217000001_nutrition_2.sql`

Ziel: Der Ernährungsbereich soll sich im Alltag so schnell bedienen lassen wie etablierte Tracker (Abläufe wie YAZIO), aber im eigenen Spotter-Design (Schwarz/Dunkelgrau, Neon-Grün, Einhandbedienung). Training bleibt der wichtigste Bereich; nichts davon wurde verändert (Regressionstests unten).

## 1. Ausgangslage (Analyse)

- Eine lange Seite `/nutrition` mit Tagesliste, Zielkarte und einem Bottom-Sheet zum Hinzufügen. Pro Lebensmittel: Suchen → Detail → Hinzufügen → Sheet schließt. Mehrere Lebensmittel = mehrmals der ganze Weg.
- Kein Mahlzeitdetail, kein Bearbeitungsmodus, keine Tagesanalyse, kein Datumskalender, kein Suchverlauf, keine Favoriten, keine Aktivitäten, keine Notizen. Wasser nur als Zahl.
- Suche: Volltext über 204.120 Open-Food-Facts-Produkte (DE) plus 161 USDA-Grundlebensmittel im Browser, aber ohne Paginierung, ohne Rangfolge nach eigener Nutzung und mit doppelten Treffern zwischen eigenen und geteilten Lebensmitteln.
- Gute Basis, die erhalten blieb: Tagebuch-Warteschlange (offline, idempotent), Einträge als Momentaufnahme (spätere Datenbankänderungen ändern alte Einträge nicht), Portionen, eigene Lebensmittel, Barcode, KI-Foto/Sprache hinter Freischaltcode.

## 2. Neue Struktur

| Seite | Inhalt |
|---|---|
| `/nutrition` | Datum mit Kalender, Pfeilen und „Heute“; Kalorien gegessen / verbleibend / verbrannt mit Ring; Makros mit Ziel und Balken; „Details“; Mahlzeitkarten (Icon, kcal, optionales Mahlzeitenziel mit Balken, Vorschau der Lebensmittel, eigener Plus-Knopf); Wasser, Aktivität, Gewicht, Notiz |
| `/nutrition/add?date&slot` | Erfassen ohne Tab-Leiste: Mahlzeit + Tag im Kopf, Schließen, Zähler der Auswahl; Methoden-Leiste (Suche, Foto, Barcode, Sprache/Text, Mahlzeiten, Eigene; Foto/Sprache nur wenn verfügbar); feste Leiste „3 Lebensmittel speichern · 640 kcal“ |
| `/nutrition/meal?date&slot` | Mahlzeitdetail: 2×2-Nährwerte, Zeilen (Name, Menge, kcal), Bearbeiten-Modus mit Checkboxen, Alle auswählen, Löschen (kurze Bestätigung + Rückgängig), Kopieren (Heute/Morgen/beliebiger Tag, jede Mahlzeit inkl. eigener), Als Mahlzeit speichern; leere Mahlzeit mit „Wie gestern“ |
| `/nutrition/day?date` | Tagesanalyse: Summen mit Ziel, Umschalter je Mahlzeit, Energieverteilung, Wasser, Schritte, Bilanz; fehlende Werte als „ohne Angabe“, nie als 0 |
| `/nutrition/goals` | Tagesziel mit Herleitung (wie bisher), verbrannte kcal addieren (Standard: aus), Mahlzeitenziele, Wasserziel, Glasgröße, Schrittziel |

Alte Bausteine `diary-day.tsx` und `diary-day-url.tsx` sind entfernt (ersetzt, nicht dupliziert). Das alte Hinzufügen-Sheet bleibt nur für Rezepte.

## 3. Umsetzung je Abschnitt des Auftrags

- **§3 Übersicht:** Budget aus einer Quelle (`domain/nutrition/budget.ts`): verbleibend = Ziel − gegessen (+ verbrannt nur mit Schalter). Ohne Ziel kein voller Balken, sondern „Kalorienziel festlegen“. Ziel-Zeile führt zu Herleitung und Einstellungen.
- **§4 Mahlzeiten:** Frühstück, Mittagessen, Abendessen, Snacks immer sichtbar (auch leer), eigene Mahlzeiten über „Eigene Mahlzeit“ (Name, dann direkt erfassen). Plus öffnet direkt die Erfassung dieser Mahlzeit.
- **§5–§7 Erfassen und Auswahl:** Plus an jedem Treffer fügt ohne Detailseite hinzu (Haken, Zähler, kurzer Hinweis, keine Rückfrage). Auswahl bleibt über neue Suche, Methodenwechsel und Schließen erhalten (gerätelokal je Konto/Tag/Mahlzeit), Tippen auf den Zähler öffnet die Übersicht mit Mengen ändern / entfernen / Summen. Gespeichert wird erst mit der festen Leiste; schnelles Mehrfachtippen erzeugt keine Duplikate (funktionale Updates, Sperre beim Speichern); bei Fehler bleibt die Auswahl.
- **§6 Suche:** letzte Suchen (pro Konto in der Datenbank, ohne Duplikate, einzeln löschbar), X zum Leeren, Abbrechen, Filter (Favoriten, Eigene, Grundlebensmittel, Produkte), Sortierung (Häufig, Zuletzt, Favoriten, Relevanz). Serverseitig `search_foods` mit normalisierten Tokens (Umlaute, ß, Schreibweisen, mehrere Wörter), Trigramm-Index und Tippfehler-Fallback, Seiten zu 25, eigene Lebensmittel zuerst; im Browser 250 ms Entprellung, Schutz vor veralteten Antworten, Seiten-Cache, Nachladen beim Scrollen. Roh/gekocht steht im Namen der Grunddaten und wird nicht vermischt.
- **§8 Lebensmitteldetail:** pro 100 g/ml und pro Menge, nur echte Einheiten (g/ml, Portionen des Produkts, eigene Portionen), Schnellmengen, sofortige Neuberechnung, Favorit, eigenes Lebensmittel bearbeiten/löschen, Eintrag ändern (gleiche ID, kein neuer Eintrag), Mahlzeit wechseln, Eintrag löschen.
- **§9–§10 Mahlzeitdetail und Bearbeiten:** wie oben; Löschen des letzten Eintrags zeigt den leeren Zustand; Kopieren behält das Original; gespeicherte Mahlzeiten sind in der Erfassung unter „Mahlzeiten“ wieder eintragbar.
- **§11 Tagesanalyse:** wie oben.
- **§12 Barcode:** Kamera mit Erkennung im Browser bzw. Ersatzlösung, ein Scan = ein Ergebnis, Kamera stoppt beim Schließen, manuelle Eingabe; nicht gefunden → eigenes Lebensmittel mit diesem Barcode, manuell suchen, erneut scannen.
- **§13–§14 KI-Foto und Sprache/Text:** Ergebnis wird geprüft und landet über „Zur Auswahl hinzufügen“ in derselben Auswahl, nichts wird automatisch gespeichert. Text geht auch ohne Mikrofon. Weiterhin nur mit Freischaltcode (experimentell).
- **§15 Datenbank:** 204.120 deutsche Produkte aus Open Food Facts (ODbL, Barcode eindeutig), 21 gepflegte Gerichte, 161 USDA-Grundlebensmittel. Keine erfundenen Werte; fehlende Nährwerte bleiben leer.
- **§16 Eigene Lebensmittel:** anlegen, bearbeiten, löschen, Favorit, privat (RLS).
- **§17 Wasser:** +250/+500/eigene Menge, Glasgröße, Ziel, Einträge ändern/löschen; optimistisch mit Rücknahme bei Fehler.
- **§18 Gewicht:** dieselben Daten wie im Fortschritt.
- **§19 Aktivitäten:** Schritte und manuelle Aktivitäten (Gehen, Laufen, Rad, Kraft, Sonstiges); kcal nur aus eigener Angabe oder MET-Schätzung mit Gewicht (gekennzeichnet); keine vorgetäuschte Anbindung (Apple Health, Health Connect, Garmin ehrlich als „noch nicht verfügbar“). Keine Doppelzählung: verbrannte kcal kommen nur aus dieser Liste.
- **§20 Notizen:** pro Tag Text und Befinden, Hunger, Energie, Verdauung (1–5).
- **§21 Fasten, §22 KI-Tagesanalyse:** nicht umgesetzt (niedrige Priorität bzw. KI-Coach ist pausiert; keine Platzhalter eingebaut).
- **§23:** keine Gamification-Popups.
- **§24:** optimistische Oberfläche mit Rücknahme; RLS für alle neuen Tabellen; Tagesgrenzen in der Zeitzone des Profils.

## 4. Robustheit (gefunden und behoben während der Tests)

- Zurück über eine Dokumentgrenze (Neuladen) hat die verzögerte Übertragung abgebrochen; Einträge blieben nur auf dem Gerät. Jetzt: Speichern überträgt sofort, und offene Einträge werden beim nächsten Start automatisch nachgesendet.
- Ein Tag, der während der Übertragung neu geladen wurde, konnte einen gerade gespeicherten Eintrag kurz verlieren. Jetzt werden frisch übertragene Einträge eine Minute lang in jeden geladenen Tag übernommen.
- „Zuletzt verwendete Menge“ fehlte direkt nach dem Speichern (Serververlauf noch alt). Jetzt zählen auch gerade übertragene Einträge.
- Zweites Speichern auf derselben Erfassungsseite ging nicht (Seite bleibt im Hintergrund erhalten, Sperre blieb gesetzt). Behoben, eigener Test.
- Netzabbruch während einer Seitenanfrage führte zur Fehlerseite. Jetzt mit `experimental.useOffline`: Anfragen warten auf die Verbindung und laufen dann weiter. Die Erfassung wird nach jedem Speichern vollständig vorgeladen und öffnet auch kurz offline.

## 5. Datenbank (Migration `20261217000001_nutrition_2.sql`)

- `nutrition_preferences`: `add_burned_kcal` (Standard aus), `water_goal_ml`, `glass_ml`, `step_goal`, `meal_kcal_targets`.
- Neue Tabellen mit RLS: `food_search_history`, `food_favorites`, `activity_logs` (kcal nur mit Herkunft), `day_notes`.
- `food_search_text()` + Trigramm-Index, `catalog_private.shared_search`, `public.search_foods(term, p_limit, p_offset)` (security invoker).
- Rein additiv; bestehende Daten bleiben unverändert.

## 6. Tests (tatsächlich ausgeführt, 17.12.2026)

| Prüfung | Ergebnis |
|---|---|
| Typecheck, Lint, Build | ohne Fehler |
| Unit | 731/731 (neu: Budget, Auswahl, Rangfolge, Wasser, Aktivität, URL-Auswertung) |
| Integration (lokale Supabase) | 74/74 (neu: Privatsphäre der 4 neuen Tabellen, `search_foods` nur eigene Lebensmittel) |
| E2E mobil (Pixel 7) | 78/78 |
| E2E kleines Handy (iPhone SE) + Desktop | 116/116 |
| Referenztest §26 | grün: Ziel 2.100, verbrannt 169; Berliner 65 g → gegessen 209, verbleibend 1.891, K 28,0 g / E 5,2 g / F 8,3 g; Löschen mit Abbrechen und Bestätigen → alles wieder 0 |
| Training-Regression | alle Trainings-Specs grün (Plan, Generator, Trainingsmodus, Entlastung, Import, Verlauf) |

Nach der letzten Korrektur (Speichern-Sperre) wurden die Ernährungs-Specs auf allen drei Geräteprofilen erneut ausgeführt.

## 7. Messwerte (lokal, Produktions-Build, Pixel-7-Emulation, CPU 4× gedrosselt)

Zeit vom Tippen bis zur sichtbaren Reaktion, gemessen mit Playwright (enthält dessen Abfrageintervall, also eher zu hoch), 3 Durchläufe:

| Aktion | Erster | Danach |
|---|---|---|
| Plus an Mahlzeit → Erfassung sichtbar | 421 ms | 177–178 ms |
| Tippen „Apfel“ → erster Treffer | 200 ms | 99–104 ms |
| Plus am Treffer → Haken + Zähler | 333 ms | 219–240 ms |
| Speichern → Übersicht mit Eintrag | 455 ms | 305–348 ms |
| Mahlzeit öffnen → Liste sichtbar | 214 ms | 110–118 ms |

Suche in der Cloud-Datenbank (Probelauf der Funktion vor dem Ausrollen, 204.120 Produkte): etwa 45 ms je Anfrage.

## 8. Offen / bewusst nicht umgesetzt

- Foto einer Mahlzeit (§9), Fasten (§21), KI-Tagesanalyse (§22), Widgets.
- Nicht auf einem echten iPhone geprüft (Kamera für Barcode, PWA, Einhandbedienung nur emuliert).
- Echte Gemini-Antworten für Foto/Sprache in diesem Ablauf nicht erneut geprüft (Tests mit Test-Anbieter).
- Rangfolge bei mehrdeutigen Wörtern hängt an Open-Food-Facts-Namen (z. B. „Berliner“ findet auch ein Bier); eigene und häufig genutzte Lebensmittel stehen vorne.
- Bricht das Netz in den ersten Sekunden nach einem Speichern weg, wartet das Öffnen der Erfassung auf die Verbindung (keine Fehlerseite, nichts geht verloren).

## 9. Bewertung (eigene Einschätzung, 1–10)

| Bereich | Note | Begründung |
|---|---|---|
| Bedienung Erfassen | 8,5 | Plus → Treffer-Plus → Speichern; Mehrfachauswahl wie bei etablierten Trackern. Fehlt: Test auf echtem Gerät |
| Übersicht | 8,5 | Alles Wichtige auf einem Bildschirm, Ziele nachvollziehbar |
| Mahlzeit bearbeiten | 8,5 | Löschen, Kopieren, Als Mahlzeit speichern komplett |
| Suche | 8 | Schnell, tolerant, paginiert; Rangfolge bei OFF-Namen noch verbesserbar |
| Datenqualität | 8 | 204.120 echte Produkte + Grunddaten, keine erfundenen Werte; OFF-Qualität schwankt |
| Zuverlässigkeit | 8,5 | Warteschlange, sofortige Übertragung, Nachsenden, Netzabbruch ohne Fehlerseite |

UX-Ziel 9/10 ist nach eigener Einschätzung erst mit einem Test auf einem echten iPhone belastbar zu bestätigen.
