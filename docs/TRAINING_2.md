# Spotter Training 2.0

Auftrag: Master-Prompt „Spotter Training 2.0“ von Jason (16.12.2026). Umsetzung in aufeinander aufbauenden Phasen, jede Phase getestet und einzeln veröffentlicht. Dieses Dokument ist der laufende Bericht; spätere Sitzungen setzen hier fort.

| Phase | Inhalt | Stand |
| --- | --- | --- |
| 1 | Trainingsmodus (kritisch): Übungsnavigation, Satzerfassung, letzte Leistung, Pausentimer, Einstellungen, Rückgängig, Reihenfolge per Drag-and-drop | live |
| 2 | Trainingsübersicht mit Wochenkalender, Tagesansicht mit Muskelkarte, Planeditor mit Tabs und Drag-and-drop, Planverwaltung, „Neuer Plan“ | live |
| 3 | Generator-Assistent nur für den Plan mit Vorschau, Scheibenrechner im Training | live |
| 4 | Entlastungswoche (Deload), Trainings als CSV, Abschlussbewertung | live |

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

## Phase 2 – Übersicht, Tagesansicht, Planeditor, Planverwaltung

### Umgesetzt
- **Wochenkalender Mo–So** oben auf „Training“: Datum, heute grün, Punkte für trainiert (grün), teilweise (gelb), geplant (Ring), übersprungen (grau). Blättern per Pfeil oder Wischen (8 Wochen zurück, 4 voraus), „Heute“ springt zurück. Ein angetippter Tag zeigt seine Trainings (abgeschlossene öffnen den Verlauf, geplante die Tagesansicht). Vergangene Wochen zeigen nur echte Trainings, künftige nur feste Wochentage.
- **Plankopf:** Planname (öffnet die Planseite), „Aktiver Plan · Woche n“, „Meine Pläne (n)“ und das Planmenü daneben. Wochenvolumen und „Warum dieser Plan?“ stehen jetzt auf der Planseite statt auf der Übersicht.
- **Tageskarten:** jeder Trainingstag als Karte mit Name, Status (Als Nächstes, Vollständig, Teilweise, Abgebrochen, Übersprungen), Wochentag oder „Flexibel“, Übungen · Sätze · Dauer und 4 Übungsbildern plus „+n“. Die nächste Einheit ist grün umrandet. Die ganze Karte ist antippbar; die Start-Knöpfe auf jeder Zeile sind weg (vorher standen bis zu 5 „Starten“ untereinander).
- **Tagesansicht** (Vollbild, gleitet von rechts, Adresse `?tag=<id>`, Zurück-Geste/Escape/Pfeil schließen, Fokus startet auf „Zurück“): Plan · Woche · Tag x von y, Name, Status, Kennzahlen Übungen/Arbeitssätze/Dauer, Muskelkarte vorne und hinten mit Satzliste (Hauptmuskel zählt voll, Hilfsmuskel halb), alle Übungen mit Bild, Gerät, Sätze × Wdh., RIR und Empfehlung, „Diese Woche verschieben/überspringen“, „Training starten“ (bzw. „Training fortsetzen“) fest unten. Menü: Tag im Plan bearbeiten, Plan teilen, Hilfe. Der Inhalt wird erst beim Öffnen eingehängt (kleineres DOM auf der Übersicht).
- **Planeditor neu:** feste Kopfzeile (Abbrechen mit Rückfrage bei Änderungen, Titel, Planüberblick mit Punkt bei Hinweisen/Fehlern), Planname, Tage als Tabs (antippen wechselt, gedrückt halten und ziehen ordnet um, „+“ fügt hinzu), Tagname/Wochentag/Tagesmenü (duplizieren, nach vorne/hinten, entfernen mit Rückfrage), Kennzahlen, kompakte Muskelkarte. Übungen als Karten mit Griff, Bild, Gerät und antippbaren Werten (Sätze, Wdh., RIR, Pause, Aufwärmsätze); Antippen öffnet darunter einen kompakten Editor (Stepper, Wdh. von–bis, RIR in 0,5-Schritten, Pause, Aufwärmsätze, Normal/Dropsatz, Notiz, Ersetzen, Duplizieren, Supersatz, hoch/runter, entfernen). „Auswählen“ ändert oder entfernt mehrere Übungen auf einmal. Speichern fest unten über der Navigation („Keine Änderungen“ grau, doppeltes Tippen gesperrt). Der Entwurf liegt zusätzlich auf dem Gerät; Tabwechsel verlieren nichts. Fehler stehen beim betroffenen Tag.
- **Drag-and-drop** (gleicher Hook wie im Trainingsmodus): Übungen am Griff sofort, sonst nach 280 ms Halten; Tage per Halten. Das gezogene Element folgt dem Finger, andere weichen animiert aus, Auto-Scroll am Rand, kurze Vibration beim Anheben, Escape/abgebrochener Touch stellt die alte Reihenfolge her. Felder und Knöpfe starten nie einen Ziehvorgang. Gespeichert wird als neue Planversion, abgeschlossene Trainings bleiben unverändert.
- **Neuer Plan** (`/training/new`): „Plan aus deinen Angaben generieren“, „Leeren Plan selbst erstellen“, „Plan importieren“. „Meine Pläne“ hat dieselben drei Wege oben.
- **Planmenü:** Bearbeiten, Aktivieren (nicht aktive), Umbenennen, Duplizieren, Teilen, Exportieren, Archivieren, Löschen (nur nicht aktive Pläne, mit Rückfrage; Trainings, Rekorde und Verläufe bleiben, weil sie nur auf den Plan verweisen).

Technik: Kalenderlogik `src/lib/domain/training/calendar.ts`, Muskelbelastung `muscle-map.ts`, Trainingswoche `planWeek` in `plan-info.ts`, Editor-Hilfen `plan-edit.ts` (`applyBulk`, `copyDay`), alle mit Unit-Tests. `PlanIssue.dayIndex` ordnet Prüfhinweise einem Tag zu. Oberfläche: `week-calendar.tsx`, `day-detail.tsx`, `muscle-map.tsx` (eigene SVG-Figuren), `plan-builder.tsx`, `plan-actions.tsx`. Keine Datenbankänderung (`deletePlan` nutzt die bestehende RLS „eigene Zeilen“).

### Behobene Fehler und Verbesserungen gegenüber vorher
- Übersicht war eine lange Liste aufklappbarer Zeilen mit je eigenem Start-Knopf, Planinfos und Wochenleiste ohne Blättern; jetzt Kalender + Karten + Tagesansicht.
- Im alten Editor standen alle Felder aller Übungen offen untereinander (sehr lang auf dem Handy), Reihenfolge nur per Pfeil; jetzt Chips, ein Editor zur Zeit, Ziehen.
- Beim Prüfen entdeckt und vor der Veröffentlichung behoben: Mehrfachänderung hätte leere Felder mit „unbekannt“ überschrieben (jetzt Unit-Test), Fehler eines anderen Tages waren nicht zuzuordnen.
- Eingabefelder in verschiebbaren Karten bleiben auf iOS auswählbar (`user-select` gezielt zurückgesetzt).

### Tests
- Typecheck, Lint, Build grün; Unit 682 (neu: `calendar`, `muscle-map`, `plan-edit`, `planWeek`), Integration 71/71.
- E2E: mobil 70/70, kleines Handy + Desktop 102/104 im Gesamtlauf, die zwei übrigen nach Testkorrektur einzeln grün (Ziehen auf kleinem Bildschirm braucht sichtbare Karten und eine hydrierte Seite; Escape-Test wartet auf den Fokus). Neu: `e2e/training-overview.spec.ts` (Kalender blättern, Tagesansicht per Karte, Zurück-Geste, direkter Link, Escape, Start, Status nach Abbruch im Kalender; „Neuer Plan“, nur speichern mit Doppeltipp, Löschen nicht aktiver Pläne) und im Editor `e2e/plan-builder.spec.ts` (Chips, Tabs, Ziehen von Übungen am Griff und von Tagen per Halten, Mehrfachauswahl, Abbrechen verwirft, Speichern als neue Version mit geprüfter Reihenfolge in der Datenbank). Angepasst: Tests, die aufklappbare Zeilen oder „Starten“ je Zeile erwarteten.

### Leistung (gemessen)
Wie in Phase 1: im Browser vom Antippen bis zum gezeichneten Bild, CPU 4× gedrosselt, Produktions-Build lokal.

| Aktion | Ziel | gemessen (3 Durchläufe) |
| --- | --- | --- |
| Tagesansicht öffnen | < 300 ms | 174 · 67 · 43 ms |
| Tabwechsel Heute → Training | < 200 ms | 68 · 86 · 85 ms |
| Planeditor öffnen (Serverseite) | < 300 ms | 405 · 245 · 271 ms (erster Aufruf über dem Ziel) |
| Wert-Chip → Editor | < 100 ms | 58 · 59 · 134 ms |
| Tag-Tab wechseln | < 150 ms | 70 · 90 · 33 ms |
| Ziehen (Bildabstand) | 60 fps ≈ 16,7 ms | Ø 16,7 · 17,0 · 18,7 ms, längstes Bild 17 · 33 · 100 ms |

### Offen nach Phase 2
- Planeditor öffnet beim ersten Aufruf in ~0,4 s (Server rendert die Seite); Vorladen beim Öffnen des Menüs wäre die nächste Verbesserung.
- „Deload“ im Tagesmenü sowie „Verlängern“/„Wiederholen“ im Planmenü fehlen bewusst: Es gibt noch keine Planlaufzeit und keinen Deload-Zustand, Knöpfe ohne Funktion wären gegen die Regeln. Kommt mit Phase 3.
- Generator als Schritt-Assistent mit Vorschau (Abschnitt 6 des Auftrags) baut weiter auf dem bestehenden Onboarding auf: Phase 3.

Screenshots: Projektordner `reports/training-2/phase-2/`.


## Phase 3 – Plan generieren und Scheibenrechner

### Ausgangslage (Analyse)
- Progression (Engine 1.2.0: doppelte Progression mit RIR, Begründung je Empfehlung, im Training überschreibbar) und der Hinweis auf eine Entlastungswoche bei nachlassender Leistung waren schon vorhanden und werden in dieser Phase nicht umgebaut.
- Der Generator war nur über „Angaben ändern“ (`/onboarding?edit=1`) erreichbar. Dieser Weg speicherte neben dem Plan auch Profil, Ziele und Ernährungsziel neu und legte **für heute einen Gewichtseintrag an**, auch wenn sich das Gewicht nicht geändert hatte (erfundener Messwert). Ein neuer Plan ohne Nebenwirkungen war damit nicht möglich.

### Umgesetzt
- **„Plan generieren“** (`/training/generate`), erreichbar über „Neuer Plan“, „Meine Pläne“ und „Plan erstellen lassen“ auf Heute: 4 Schritte statt 7 (Ziel · Training · Schwerpunkte · Vorschau), vorbelegt mit den gespeicherten Angaben. Ziel, Erfahrung, Tage, Dauer, Wunsch-Wochentage, Ort und Geräte, Prioritäten, Beschwerden, bevorzugte und ausgeschlossene Übungen. Körperdaten, Ernährungsziel und Gewicht bleiben unberührt (per E2E gegen die Datenbank geprüft).
- **Vorschau vor dem Speichern:** Kennzahlen (Tage, Sätze pro Woche, Ø Dauer), Muskelkarte der ganzen Woche, jeder Tag mit Übungsbildern, Sätzen × Wiederholungen und „Priorität“-Markierung, aufklappbar „Warum dieser Plan?“ (Begründung des Generators) und Hinweise. Die Vorschau rechnet mit derselben Funktion wie das Speichern.
- **Drei Abschlüsse:** „Plan aktivieren“ (neuer Plan wird aktiv, der bisherige bleibt unter „Meine Pläne“), „Nur speichern“ (inaktiv, öffnet die Planseite; doppeltes Tippen legt nur einen Plan an) und „Bearbeiten“ (Vorschlag geht als Entwurf in den Planeditor, gespeichert wird erst dort; „Abbrechen“ verwirft nach Rückfrage und führt zurück zum Generator).
- **Scheibenrechner** im Training bei allen Langhantel- und SZ-Übungen (Knopf „Scheiben“ neben dem Gerät): Zielgewicht eintippen oder ±2,5 kg, Stange als Grafik mit den Scheiben, „Pro Seite“ und die Rechnung (z. B. 20 kg Stange + 2 × 40 kg = 100 kg). Geht das Gewicht mit den vorhandenen Scheiben nicht genau, nennt er das nächste machbare Gewicht darunter und darüber zum Antippen. Stangengewicht (20/15/10/7,5 kg, SZ getrennt) und vorhandene Scheiben (25 bis 0,5 kg) bleiben auf dem Gerät gespeichert. „… für Satz n übernehmen“ schreibt das Gewicht in den aktuellen bzw. nächsten offenen Satz. Körpergewichtsübungen an der Stange (z. B. Rudern im Hang) und Zeitübungen bekommen keinen Rechner.

Technik: `generateTrainingPlan`/`trainingProfileOf` in `src/lib/domain/onboarding/setup.ts` (Onboarding und Generator teilen sie), `planGeneratorSchema` in `src/lib/validation/onboarding.ts`, `generatedToManualDays` in `plan-edit.ts`, Server-Aktion `createGeneratedPlan` (`src/server/plan-actions.ts`, gleiche RPC `create_training_plan` wie bisher). Scheiben: `src/lib/domain/workout/plates.ts` (kleinste Scheibenzahl in Vierteln eines Kilogramms, keine Rundungsfehler), Oberfläche `src/components/workout/plate-calculator.tsx`, Einstellungen in `src/lib/workout/prefs.ts`. Keine Datenbankänderung.

### Behobene Fehler
- „Angaben ändern“ legt keinen Gewichtseintrag für heute mehr an, wenn das Gewicht gleich geblieben ist (`src/server/onboarding-actions.ts`).
- Ein Homegym ohne Geräte wird schon im Schritt „Training“ mit „Wähle dein verfügbares Equipment.“ angehalten statt erst beim Speichern.

### Tests
- Unit 693 (neu: `plates.test.ts` mit 7 Fällen inkl. Rundung, Näherung, nur Stange, ohne Scheiben; `setup.test.ts`: Generator = Onboarding-Plan, Ausstattung Studio/Homegym, Schema-Fehler), Integration 71/71.
- E2E neu: `e2e/plan-generator.spec.ts` (alle Schritte, Fehler bei Homegym ohne Geräte, Vorschau mit Muskelkarte und Begründung, „Nur speichern“ per Doppeltipp = genau ein neuer inaktiver Plan, keine neuen Zeilen in Gewicht/Ernährungsziel/Zielen, gespeicherte Trainingsangaben; „Bearbeiten“ ohne Speichern, Abbrechen zurück; „Plan aktivieren“) und `e2e/plate-calculator.spec.ts` (100 kg = 25 + 15, 61 kg → 60/62,5 kg, Scheibe abwählen, Stange 15 kg, Übernehmen in Satz 1, Einstellungen nach Neuladen).
- Gesamtlauf: mobil 73/73, kleines Handy + Desktop 109/109, keine Wiederholungen nötig.

### Leistung (gemessen)
Wie in Phase 1 und 2: im Browser vom Antippen bis zum gezeichneten Bild, CPU 4× gedrosselt, Produktions-Build lokal.

| Aktion | Ziel | gemessen (3 Durchläufe) |
| --- | --- | --- |
| Generator: nächster Schritt | < 150 ms | 70 · 45 · 61 ms |
| Generator: Vorschau berechnen und zeigen (Plan wird im Browser erzeugt) | < 300 ms | 192 · 213 · 80 ms |
| Scheibenrechner öffnen | < 100 ms | 50 · 55 · 62 ms |
| Scheibenrechner +2,5 kg (neu rechnen) | < 100 ms | 27 · 28 · 36 ms |

### Offen nach Phase 3
- Entlastungswoche als echter Zustand (Sätze reduziert, RIR höher, Progression ignoriert diese Woche) und damit „Deload“ im Tagesmenü: Phase 4, braucht eine Migration.
- „Verlängern“/„Wiederholen“ im Planmenü weiter ohne Planlaufzeit nicht sinnvoll.
- kg/lb-Umschaltung weiterhin nicht umgesetzt (Empfehlungstexte und Steigerungen sind in kg gespeichert).

Screenshots: Projektordner `reports/training-2/phase-3/`.


## Phase 4 – Entlastungswoche und CSV-Export

### Ausgangslage (Analyse)
- Spotter erkannte nachlassende Leistung (e1RM-Trend über 6 Wochen) und empfahl eine Entlastungswoche, konnte sie aber nicht durchführen: Es gab keinen Zustand dafür. Wer sie trotzdem machte (leichter, weniger Sätze), dessen leichte Trainings zählten wie normale: Die Progression rechnete mit ihnen weiter (bei fehlenden Wiederholungen bis zu „Gewicht reduzieren“), und der Ermüdungshinweis bezog sie in sein 6-Wochen-Fenster ein.
- Den Trainingsverlauf gab es nur im JSON-Gesamtexport, nicht als Tabelle (Abschnitt 17 des Auftrags).

### Umgesetzt
- **Entlastungswoche als echter Zustand** (neue Tabelle `deload_weeks`, Spalte `workout_sessions.is_deload`, Migration `20261216000001_deload_weeks.sql`). Starten über das Planmenü, das Tagesmenü der Tagesansicht oder direkt aus dem Ermüdungshinweis; vorher ein Blatt mit den Regeln. Läuft 7 Tage ab heute.
- **Regeln** (Produktentscheidung, in `docs/knowledge/training.md` festgehalten): halbe Satzzahl (aufgerundet, mindestens 1), gleiches Gewicht wie zuletzt, 2 Wiederholungen weniger, RIR-Ziel +2 (höchstens 4). Die Vorbelegung im Training heißt „Empfehlung vorbelegt: Entlastung · 60 kg × 6“ und lässt sich wie jede Empfehlung überschreiben. Ohne Vorgeschichte wird kein Gewicht erfunden.
- **Sichtbar überall gleich:** Banner „Entlastungswoche bis Di., 22. Dez.“ auf Training, Hinweis in der Tagesansicht, „Entlastungswoche ·“ auf Heute, Satzzahlen und Muskelkarte mit den halbierten Sätzen. „Vorzeitig beenden“ mit Rückfrage (am Starttag wird die Woche entfernt, sonst endet sie gestern).
- **Progression ignoriert die Woche:** Trainings in der Entlastungswoche werden als solche gespeichert, erzeugen keine Empfehlungen, schließen offene Empfehlungen nicht ab und zählen nicht als Vorgeschichte der doppelten Progression. Nach dem Ende vergleicht der Ermüdungshinweis nur Trainings danach, damit er nicht sofort wieder anschlägt. Zweimal Starten legt keine zweite Woche an.
- **Trainings als CSV** (`/api/export/workouts`): eine Zeile je erledigtem Satz mit Datum, Uhrzeit (Zeitzone des Profils), Training, Status, Entlastungswoche, Übung, Satz, Satztyp, Gewicht, Wiederholungen, Dauer und RIR. Semikolon und Dezimalkomma, öffnet in deutschem Excel und Numbers; fehlende Werte bleiben leer, Formeln in Namen werden entschärft. Erreichbar über „CSV“ im Trainingsverlauf und „Trainings als Tabelle“ im Profil.

Technik: Regeln in `src/lib/domain/training/deload.ts` (reine Funktionen, getestet), Auswertung in `evaluate.ts` (`isDeload`, Vorgeschichte ohne Entlastungstrainings), Zustand und Ermüdung in `src/server/workout-queries.ts` (`getDeloadState`, `getFatigueAssessment`), Abschluss in `workout-actions.ts`, Aktionen in `src/server/deload-actions.ts`, Oberfläche `src/components/training/deload.tsx`, CSV in `src/lib/domain/workout/csv.ts`. `deload_weeks` hat RLS (nur eigene Zeilen, per Integrationstest geprüft) und ist im JSON-Gesamtexport enthalten.

### Tests
- Unit 702 (neu: `deload.test.ts` mit 5 Fällen, zwei Fälle in `evaluate.test.ts`, `csv.test.ts`), Integration 72/72 (neu: Entlastungswochen nur für den Besitzer lesbar und änderbar, höchstens 14 Tage, Ende nicht vor Beginn).
- E2E `e2e/deload.spec.ts`: Hinweis bei nachlassender Leistung und Start daraus; Start über das Planmenü, kein zweiter Start, Tagesansicht, halbe Sätze mit RIR 4 und „60 kg × 6“, Speichern als Entlastungstraining, offene Empfehlung bleibt offen, CSV mit Kopfzeile und markierten Sätzen, vorzeitig beenden.
- Gesamtlauf: mobil 74/74, kleines Handy + Desktop 109/111; die zwei roten waren der neue CSV-Schritt gegen den Build ohne CSV-Route. Nach dem Neubau `deload.spec.ts` auf allen drei Geräten 5/5 und die Profil-Tests (`beta`, `training-first`) 6/6.

### Leistung (gemessen)
Wie in den Phasen 1–3: im Browser vom Antippen bis zum gezeichneten Bild, CPU 4× gedrosselt, Produktions-Build lokal.

| Aktion | Ziel | gemessen (3 Durchläufe) |
| --- | --- | --- |
| Planmenü → Blatt „Entlastungswoche starten?“ | < 100 ms | 39 · 37 · 37 ms |
| Starten bis Banner sichtbar (Server-Aktion + Neuladen der Seite) | < 300 ms | 265 · 248 · 221 ms |
| Tagesansicht öffnen während der Entlastungswoche | < 300 ms | 123 · 66 · 81 ms |

### Offen nach Phase 4
- Keine Planlaufzeit bzw. Mesozyklen: Entlastung wird bei Bedarf gestartet, nicht im Voraus eingeplant; „Verlängern/Wiederholen“ im Planmenü fehlt deshalb weiter.
- kg/lb-Umschaltung weiterhin nicht umgesetzt.

Screenshots: Projektordner `reports/training-2/phase-4/`.

## Abschlussbewertung Training 2.0

Bewertet nach beobachteten Ergebnissen (Walkthroughs, Messungen, Tests), nicht nach Funktionsliste. „Vorher“ = Stand nach Audit 3 (13.12.). Ziel des Auftrags war 9/10; **erreicht ist es in keinem Bereich**, die Gründe stehen in der letzten Spalte.

| Bereich | Vorher | Nachher | Was fehlt zur 9 |
| --- | --- | --- | --- |
| UX (Bedienung, Wege) | 7,5 | 8,5 | Kein Test auf einem echten iPhone; Wischgesten nur per CDP-Touch simuliert |
| Trainingsmodus | 8 | 8,5 | kg/lb fehlt; Ton bei gesperrtem Bildschirm (Web-Grenze); kein Langzeittest mit echtem Training |
| Planerstellung | 7,5 | 8 | Keine Mesozyklen/Planlaufzeit, keine eingeplante Entlastung; Generator-Vorschau ohne Vergleich zweier Varianten |
| Planbearbeitung | 7,5 | 8,5 | Editor öffnet beim ersten Aufruf in ~0,4 s (Ziel 0,3 s); kein Rückgängig im Editor selbst |
| Progression | 7,5 | 8 | Entlastung jetzt echt, aber keine Periodisierung über Wochen; Empfehlungen nur doppelte Progression |
| Übungsdatenbank | 8 | 8 | In dieser Runde nicht bearbeitet; deutsche Anleitungen nur für einen Teil der 907 Übungen |
| Fortschritt | 7,5 | 7,5 | CSV-Export neu, aber Fortschrittsseite und Diagramme nicht überarbeitet (kein Übungsvergleich, keine Körpermaß-Grafik im Trainingskontext) |
| Performance | – | 8,5 | Alle gemessenen Aktionen im Ziel außer erstem Editor-Aufruf; nur lokal mit gedrosselter CPU gemessen, nicht auf echtem Gerät und Netz |
| Design | 7,5 | 8,5 | Einheitliche Blätter, Karten und Farben; Feinschliff an Übergängen (Seitenwechsel ohne Animation) offen |
| Zuverlässigkeit | 8,5 | 8,5 | Alle Tests grün auf drei Geräten, Offline geprüft; echte Mehrgeräte-Nutzung und lange Offline-Phasen nicht im Feld getestet |

Größte Hebel für die nächste Runde: Test auf Jasons iPhone (UX, Performance), Mesozyklus mit Planlaufzeit und eingeplanter Entlastung (Planerstellung, Progression), Fortschrittsseite mit Übungsverläufen (Fortschritt), Editor vorladen (Planbearbeitung).
