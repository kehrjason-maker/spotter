# Spotter Training 2.0

Auftrag: Master-Prompt „Spotter Training 2.0“ von Jason (16.12.2026). Umsetzung in aufeinander aufbauenden Phasen, jede Phase getestet und einzeln veröffentlicht. Dieses Dokument ist der laufende Bericht; spätere Sitzungen setzen hier fort.

| Phase | Inhalt | Stand |
| --- | --- | --- |
| 1 | Trainingsmodus (kritisch): Übungsnavigation, Satzerfassung, letzte Leistung, Pausentimer, Einstellungen, Rückgängig, Reihenfolge per Drag-and-drop | live |
| 2 | Trainingsübersicht mit Wochenkalender, Tagesansicht mit Muskelkarte, Planeditor mit Tabs und Drag-and-drop, Planverwaltung, „Neuer Plan“ | in Arbeit |
| 3 | Progression, Generator-Assistent, Deload/Periodisierung (soweit sinnvoll) | offen |

## Phase 1 – Trainingsmodus

### Umgesetzt
- **Eine Übung im Fokus** statt einer langen Liste aller Übungen: großer Name, Gerät, Bild, Vorgabe (z. B. „3 × 6–10 Wdh. · RIR 2“), Pause, Fortschritt „x/y erledigt“.
- **Übungsleiste oben** mit Bild je Übung: aktuelle Übung umrandet, erledigte mit Haken, angefangene mit gelbem Punkt, übersprungene gedimmt, Supersatz-Kennung. Antippen wechselt sofort, die Leiste scrollt die aktuelle Übung in die Mitte.
- **Untere Leiste (Daumenbereich):** vorherige Übung, „Nächste Übung: …“, wenn alles erledigt „Abschließen“, sonst „Übung hinzufügen“; Pause von Hand starten. Während der Satzpause zeigt sie den Timer.
- **Satzerfassung:** Spalten Satz · kg · Wdh. (bzw. Sek.) · RIR (abschaltbar) · geschätztes 1RM · Haken. Aufwärmsätze getrennt und einklappbar (A1, A2 …). Vorschläge grau, eigene Eingaben weiß, erledigte Sätze grün hinterlegt; der nächste offene Satz ist umrandet.
- **Nach dem Haken:** sofort lokal gespeichert, Hinweis „Satz 1 erledigt · Rückgängig“ (4 s; nimmt Haken und Pause zurück, Werte bleiben), Pause startet, nach der letzten Serie wechselt Spotter nach 0,7 s zur nächsten Übung mit offenen Sätzen (im Supersatz abwechselnd). Ein erledigter Satz schließt nie das Training ab.
- **Letztes Training direkt unter den Sätzen:** Datum, Sätze („Satz 1  75 kg × 10“), 1RM, persönlicher 1RM-Rekord bzw. „Neuer Rekord“, Veränderung heute; „Verlauf (n Einheiten)“ öffnet die letzten 5 Einheiten als Sheet, ohne das Training zu verlassen.
- **Pausentimer:** −15/+15 s, anhalten/fortsetzen, neu starten, überspringen; Signal (Ton/Vibration) genau einmal und nur, wenn die App beim Ablauf offen ist; Berechnung aus gespeichertem Endzeitpunkt, daher korrekt nach Sperrbildschirm oder App-Wechsel.
- **Einstellungen (ein Menü):** Name, Startzeit (geprüft: nicht in der Zukunft, höchstens 24 h zurück, vor dem ersten Satz), Dauer, RIR erfassen an/aus, Signalton, Vibration, pausieren, zurücksetzen (mit Rückfrage), Notiz; „Training abbrechen“ und „Abschließen“ fest unten.
- **Reihenfolge ändern:** Sheet mit Griff (sofort ziehen) oder langem Drücken (280 ms) auf der Zeile; Karte hebt sich ab, andere weichen animiert aus, Auto-Scroll am Rand, Escape bricht ab; Pfeile als Alternative ohne Ziehen. Sheets lassen sich am Griff nach unten wegwischen.
- **Abschließen:** fragt bei offenen Sätzen nach und nennt das Ergebnis (vollständig/teilweise); Abbrechen bietet „Als abgebrochen speichern“ oder „Verwerfen“ (mit zweiter Bestätigung).

Technik: reine Logik in `src/lib/domain/workout/session.ts` (neue Aktionen `reorderExercises`, `renameWorkout`, `setStartedAt`, `resetWorkout`, `resetRest`; `nextExerciseAfter`, `exerciseState`, `workoutProgress`, `startTimeError`, `setE1rm`), Oberfläche in `src/components/workout/` (`workout-screen.tsx`, `workout-exercise.tsx`, `workout-menus.tsx`, `rest-timer.tsx`), Drag-and-drop als wiederverwendbarer Hook `src/components/ui/sortable.ts` (nur `transform`, kein React-Rendern je Bewegung). Keine Datenbankänderung; Name und Startzeit laufen über die bestehende Synchronisierung.

### Behobene Fehler und Verbesserungen gegenüber vorher
- Kopfzeile sprang beim Speichern auf zwei Zeilen; jetzt eine Zeile (Speichern als Symbol, Warnungen weiter mit Text).
- RIR/RPE-Umschalter stand doppelt (Aufwärm- und Arbeitssätze), jetzt einmal.
- „Übung hinzufügen“ stand bis zu dreimal auf dem Bildschirm, jetzt immer genau einmal.
- Korrektur eines gespeicherten Trainings beginnt bei der ersten Übung (dort sitzen die Tippfehler), ein laufendes Training bei der Übung mit dem nächsten offenen Satz.
- Spalte „Vorher“ (eng auf dem Handy) ersetzt durch den Block „Letztes Training“ mit Datum, 1RM und Rekord.

### Tests
- Typecheck, Lint, Build grün; Unit 667 (neu u. a. `training-mode.test.ts`), Integration 71/71.
- E2E: mobil 67/67, kleines Handy + Desktop 100/100 (Foto- und Spracherfassung brauchen den Test-Anbieter `MEAL_SCAN_PROVIDER=mock` und laufen separat, 8/8). Neuer Test `e2e/training-mode.spec.ts`: Übungsleiste, Rückgängig, Pausentimer, Reihenfolge per Maus-Drag am Griff und per Pfeil, Einstellungen, Speichern von Name und Reihenfolge. Angepasst: Tests, die alle Übungen gleichzeitig erwarteten oder „Training pausieren“ direkt suchten.
- Zusätzlich geprüft (Walkthrough): Ziehen per Touch mit langem Drücken (CDP-Touch-Events) ordnet korrekt um.

### Leistung (gemessen)
Zeit vom Antippen bis zum nächsten gezeichneten Bild, im Browser gemessen, CPU 4× gedrosselt (Mittelklasse-Handy), Produktions-Build lokal:

| Aktion | Ziel | gemessen (3 Durchläufe) |
| --- | --- | --- |
| Satz abhaken | < 100 ms | 119 · 33 · 33 ms (erster Haken lädt Signalton/Timer) |
| Übung wechseln | < 150 ms | 44 · 27 · 31 ms |
| Einstellungen öffnen | – | 46 · 77 · 29 ms |
| Pause +15 s | < 100 ms | 26 · 28 · 28 ms |

### Offen nach Phase 1
- Gewichtseinheit kg/lb: noch nicht umgesetzt (betrifft Speicherung, Empfehlungen und Anzeige app-weit), deshalb nicht im Menü.
- Deload-Modus im Training: kommt mit Phase 3 (braucht ein Feld im Plan bzw. in der Einheit), deshalb nicht im Menü.
- Ton bei gesperrtem Bildschirm: Web-Apps dürfen im Hintergrund nicht zuverlässig klingeln; die Pause selbst läuft korrekt weiter. Ehrlich in den Einstellungen erklärt.

Screenshots: Projektordner `reports/training-2/phase-1/`.
