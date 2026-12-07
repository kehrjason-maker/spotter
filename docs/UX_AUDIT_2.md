# UX-Audit 2: Trainingsfokus und Benutzerfreundlichkeit (2026-12-07)

Auftrag: Jasons Spezifikation „UX-Audit umsetzen, Trainingsfokus stärken und Benutzerfreundlichkeit perfektionieren“ (Abschnitte 1–20). Gezielte Verbesserungen statt Neugestaltung: weniger Knöpfe, weniger Wiederholungen, weniger Scrollen, eine Statuslogik für alle Seiten. Umgesetzt in einem PR (Runden A–F), Branch `claude/project-thread-bdgmsy`.

Alle Bewertungen sind eigene Einschätzungen aus Beobachtung (Playwright auf 390 × 844, iPhone-SE- und Desktop-Emulation, Unit-/Integrations-/E2E-Tests). Kein echtes iPhone, keine Nutzerstudie.

## Bestandsaufnahme vorher (Ursachen statt Symptome)

| # | Bereich | Befund | Ursache |
|---|---|---|---|
| 1 | Heute / Training | Ein abgebrochenes Training galt als „erledigt“; die Rotation sprang danach zur übernächsten Einheit | `week.ts` wertete jede abgeschlossene Sitzung als erledigt, `lastPlanDayId` berücksichtigte auch abgebrochene |
| 2 | Heute / Training | Heute und Trainingsseite berechneten die nächste Einheit getrennt und konnten sich widersprechen | zwei Code-Pfade |
| 3 | Pläne | Gespeicherte Pläne nicht unterscheidbar; Bearbeiten erzeugte „Plan (angepasst) (angepasst)“ und aktivierte sofort | Builder speicherte jede Änderung als neuen Plan mit Namenszusatz |
| 4 | Plan bearbeiten | Notizen, Satztyp (Top-/Back-off-Satz) und Startgewicht gingen beim Bearbeiten verloren | Builder und „Änderungen übernehmen“ reichten diese Felder nicht durch |
| 5 | Trainingsseite | Alle Übungen aller Tage sichtbar, mehrere Startknöpfe, Planverwaltung mit 5 Knöpfen | gewachsene Seite |
| 6 | Fortschritt | Öffnete die letzte Woche; neue Einträge erst nach Umschalten sichtbar | Standardwoche = Vorwoche |
| 7 | Fortschritt | „84 effektive Sätze“ bei 53 geplanten Arbeitssätzen | Summe der Muskelbelastung (Hilfsmuskel × 0,5, Übungen mit 2 Hauptmuskeln doppelt) wurde als Satzzahl angezeigt |
| 8 | Fortschritt | Späte Trainings (z. B. Sonntag 23:30) landeten in der falschen Woche | Wochengrenzen in UTC statt in der Zeitzone des Nutzers |
| 9 | Fortschritt | Abgebrochene Einheiten zählten als „Einheiten“ | fehlender Statusfilter |
| 10 | Planerklärung | Lange Begründungsliste, „36 Hinweis(e)“ | alle Generatorhinweise ungefiltert |
| 11 | Ernährung | Allgemeine Suche trug nachmittags und spätabends stillschweigend in „Snacks“ ein | Mahlzeit nach Uhrzeit vorgewählt und nicht sichtbar |
| 12 | Ernährung | Lange Formelherleitung immer offen | – |
| 13 | Profil / Ernährung | „Beta: alle Funktionen freigeschaltet“, Foto-Erfassung „noch nicht verfügbar“ mit technischem Grund | nicht eingerichtete Funktion wurde trotzdem gezeigt |
| 14 | Texte | „Noch etwa 13 Tage“, „1 Einträge“, „vor 0 Tagen“, Knopf „Ziel“ | erfundene Restdauer, fehlende Einzahl |
| 15 | Übungen | 5 doppelte Einträge (z. B. „Abduktion (Maschine)“ / „Abduktorenmaschine“), „Chin-up“ als Synonym von Klimmzug, „Sit-up“ als Synonym von Crunch, Abduktion als Hüftstreckung eingeordnet; Seal Row, Pendlay Row, Meadows Row, Landmine Press, T-Bar-Rudern-Maschine fehlten | Zusammenführung zweier Quellen |

## Umgesetzt

### A – Trainingsstatus (Abschnitt 1, 2)
- Eine zentrale Funktion `trainingState` (`src/lib/domain/training/next.ts`, 11 Unit-Tests) für Heute und Trainingsseite: laufendes Training → „Training fortsetzen“; fällige Einheit → „PULL starten“; überfällig nur, wenn nichts anderes ansteht; flexible Pläne per Rotation; Ruhetag mit optionalem freien Training; kein Plan → erstellen/importieren.
- Abgebrochen zählt nie als vollständig, wird aber offen gezeigt („abgebrochen, zählt nicht“); teilweise wird als „teilweise“ markiert und im Wochenbalken halb gefüllt. Text „0 von 4 Einheiten vollständig · 1 teilweise“ statt „Plantage erledigt“.
- Rotation richtet sich nur nach vollständigen oder teilweisen Einheiten.

### B – Pläne verwalten (Abschnitt 3, 4)
- „Meine Pläne“ (`/training/plans`) mit Name, Ziel, Split, Tagen/Woche, Dauer, Prioritäten, Herkunft, Datum und Status; aktiver Plan markiert, Archiv eingeklappt. Planansicht `/training/plans/[id]` als Vorschau vor dem Aktivieren.
- Kontextmenü: Umbenennen, Duplizieren, Teilen/Exportieren, Archivieren (nicht beim aktiven Plan). Generierte Pläne heißen nach Struktur („Oberkörper / Unterkörper · 4 Tage“), gleiche Namen bekommen das Erstellungsdatum.
- Bearbeiten ändert den bestehenden Plan (intern neue Version, Verlauf bleibt verknüpft), ohne Namenszusatz. „Nur speichern“ und „Speichern und aktivieren“ getrennt; Aktivieren zeigt aktuellen und neuen Plan mit Auswirkungen. Laufende Trainings und Verlauf bleiben unberührt (Versionen, kein Überschreiben).
- Fehler behoben: Notizen, Satztyp und Startgewicht bleiben beim Bearbeiten und Übernehmen erhalten.

### C – Trainingsseite und Editor (Abschnitt 5, 6)
- Oben aktiver Plan, nächste Einheit, genau ein grüner Startknopf. Einheiten kompakt („PUSH · 6 Übungen · 18 Sätze · ca. 55 min“), Übungen erst beim Aufklappen; andere Einheiten dort startbar.
- Editor: Standardansicht Name, Sätze (− / +), Wiederholungsbereich. RIR, Pause, Aufwärmsätze, Notiz, Ersetzen, Verschieben, Supersatz und Entfernen unter „Details“. Tag-Menü (duplizieren, entfernen). Mehrfachauswahl beim Hinzufügen („3 Übungen hinzufügen“).
- Planerklärung höchstens 3 Kernaussagen; Hinweise gruppiert nach nicht erfüllt / Warnung / Empfehlung / Info, Details unter „Weitere Details“ (`explain.ts`, Tests).

### D – Fortschritt (Abschnitt 7, 11)
- Öffnet die laufende Woche („läuft · Stand heute“), Zeiträume Diese Woche / Letzte Woche / 30 Tage / 90 Tage; abgeschlossene Wochen als Rückblick gekennzeichnet; ehrliche Leerzustände.
- Wochengrenzen in der Zeitzone des Nutzers (`startOfDayInZone`, Tests inkl. Zeitumstellung).
- Statt „84 effektive Sätze“: „X von Y geplanten Arbeitssätzen absolviert“ (echte Satzzahl) und je Muskel die Aufteilung, z. B. „3 direkt + 4 indirekt × ½“, mit Erklärung, warum die Summe über alle Muskeln größer ist als die Zahl der Arbeitssätze.
- Abgebrochene Einheiten zählen nicht als Einheit und werden separat genannt.

### E – Ernährung und Verfügbarkeit (Abschnitt 9, 10)
- Beim Eintragen ist die Mahlzeit immer sichtbar und änderbar (Frühstück / Mittagessen / Abendessen / Snacks); die Uhrzeit liefert nur den Vorschlag.
- Zielkarte: Kalorien und Protein in einer Zeile, „Wie wird mein Ziel berechnet?“ und „Ziel selbst festlegen“ eingeklappt, Warnhinweise bleiben sichtbar.
- Foto-Erfassung erscheint nur, wenn Anbieter und Server-Schlüssel eingerichtet sind (zentrale Prüfung `mealScanAvailability`); im Profil zusätzlich, solange eine Einwilligung besteht (Widerruf bleibt möglich). „Beta: Pro-Funktionen inklusive“ statt „alle Funktionen freigeschaltet“. Code und Daten bleiben erhalten.

### Texte (Abschnitt 11)
- Gewichtstrend: „Für eine Trendbewertung fehlen noch Messungen. Spotter braucht dafür Messungen über 14 Tage und mindestens 6 Messungen.“ mit Stand („1 Messung bisher“) statt erfundener Restdauer. Die 14 Tage / 6 Messungen sind Spotters eigene Regel und werden so benannt.
- Einzahl/Mehrzahl zentral (`countDe`): „1 Eintrag“, „1 Satz halten“, „1 Übung“, „1 Messung“. „Ziel“ → „Ziel hinzufügen“. „vor 0 Tagen geändert“ → „heute geändert“.

### F – Übungsdatenbank (Abschnitt 12)
- 5 Dubletten zusammengeführt ohne Datenänderung (`src/lib/domain/exercises/duplicates.ts`): alte IDs bleiben gültig (Verlauf, Rekorde, Pläne, Freigaben, Importe), erscheinen aber nicht mehr in Suche, Bibliothek, Alternativen und Import. Ihre Namen sind Synonyme der Hauptübung; Verlauf, Rekorde und Vorbelegung fassen beide IDs zusammen (`exerciseFamily` in `getExerciseHistory`).
  - Abduktorenmaschine (`hip_abduction_machine` → `cable_hip_abduction`), Seitheben sitzend, Barrendips, Latzug mit V-Griff, Kurzhantel-Schulterdrücken sitzend.
- Falsche Synonyme entfernt („Chin-up“ bei Klimmzug, „Sit-up“ bei Crunch). Abduktorenmaschine als Abduktion statt Hüftstreckung eingeordnet (Generator 1.3.1).
- Neu: Seal Row, Pendlay Row, Meadows Row, Landmine Press, T-Bar-Rudern mit Brustauflage (Maschine) mit eigenen deutschen Anleitungen. Migration 0017 (rein additiv, plus Stammdatenpflege der drei korrigierten Katalogeinträge).
- Import-Zuordnungen (`IMPORT_ALIASES`) zeigen automatisch auf die Hauptübung; Jasons echter Alpha-Progression-Plan wird weiter vollständig zugeordnet (Unit-Test).

## Bewusst nicht geändert
- Kein KI-Coach, kein neues Dashboard, keine Integrationen.
- Ablauf im Training (1 Tipp pro Satz, Offline, Pausentimer) bleibt.
- Keine Löschung von Übungs-IDs oder Nutzerdaten; Dubletten werden nur ausgeblendet.

## Bewertung (1–10, eigene Einschätzung nach Beobachtung)

| Bereich | Vorher | Nachher | Begründung |
|---|---|---|---|
| Trainingsstatus und nächste Einheit | 5 | 8 | Abbruch zählt nicht mehr, eine Logik für Heute und Training, alle Fälle mit Unit- und E2E-Tests. Offen: echter Mehrwochen-Praxistest |
| Planverwaltung | 3,5 | 7 | Pläne unterscheidbar, Vorschau, Umbenennen/Duplizieren/Archivieren, Speichern ohne Aktivieren. Offen: Vergleich zweier Pläne nur über die Aktivierungsansicht |
| Planeditor | 5 | 7 | Standardansicht kurz, Details eingeklappt, Mehrfachauswahl. Offen: Ziehen zum Umsortieren, Test auf echtem Gerät |
| Trainingsübersicht | 5,5 | 7,5 | Ein Startknopf, kompakte Einheiten, Übungen auf Abruf |
| Fortschritt / Statistik | 4,5 | 7,5 | Laufende Woche, Zeitzonen korrekt, Zahlen widerspruchsfrei und erklärt |
| Ernährung (Bedienung) | 6 | 7 | Mahlzeit sichtbar, Herleitung eingeklappt. Ruht laut Strategie, daher nur Bedienfehler behoben |
| Übungsdatenbank | 6,5 | 7,5 | Dubletten und falsche Synonyme bereinigt, Lücken bei Ruderübungen geschlossen. Offen: Übungsbilder |
| Stabilität | 8 | 8 | Siehe Tests unten; kein iPhone, kein Lasttest |

## Zusätzlich gefunden (nicht in der Vorgabe)
- Bearbeiten eines Plans verwarf Notizen, Satztyp und Startgewicht (Befund 4).
- Wochengrenzen in UTC statt Nutzerzeitzone (Befund 8) und abgebrochene Einheiten als „Einheiten“ gezählt (Befund 9).
- Falsche Synonyme („Chin-up“ bei Klimmzug, „Sit-up“ bei Crunch) und Abduktorenmaschine als Hüftstreckung eingeordnet, was den Generator verfälschte (Befund 15).
- „vor 0 Tagen geändert“ beim Kalorienvorschlag (Befund 14).

## Messungen (Labor, kein Live-Wert)
Methode: zwei Produktions-Builds aus derselben Umgebung (`main` = eceeb97, dieser Branch), lokales Supabase hinter `scripts/perf/delay-proxy.mjs` (20 ms je Anfrage), gleicher Messnutzer mit 12 Wochen Verlauf (36 Einheiten, 84 Tage Ernährung und Gewicht). Keine Messung gegen die Live-Seite: die Cloud-Umgebung erreicht `*.vercel.app` nicht.

**Serverzeit bis zur fertigen Seite** (`scripts/perf/server-waves.sh`, Median aus 5 Abrufen):

| Seite | vorher | nachher | Supabase-Anfragen (Wellen) vorher → nachher |
|---|---|---|---|
| /today | 96 ms | 84 ms | 15 (2) → 15 (2) |
| /training | 153 ms | 115 ms | 16 (2) → 16 (3) |
| /progress | 145 ms | 121 ms | 16 (3) → 15 (3) |
| /nutrition | 75 ms | 71 ms | 8 (2) → 8 (2) |
| /profile | 44 ms | 41 ms | 2 (1) → 3 (1) |
| /training/plans (neu) | – | 70 ms | 4 (2) |

**Lighthouse mobil** (`scripts/perf/lighthouse.sh`, `THROTTLE=devtools`, Median aus 3 Läufen; /progress nachher aus 2 Läufen, der dritte wurde durch einen Neustart der Umgebung abgebrochen):

| Seite | Score vorher → nachher | LCP vorher → nachher | TBT vorher → nachher | CLS |
|---|---|---|---|---|
| /today | 91 → 91 | 1,56 s → 1,59 s | 337 → 355 ms | 0 → 0 |
| /training | 92 → 93 | 1,58 s → 1,55 s | 336 → 295 ms | 0 → 0 |
| /progress | 92 → 95 | 1,60 s → 1,55 s | 329 → 235 ms | 0 → 0 |

LCP-Unterschiede liegen im Rauschen (±40 ms zwischen Läufen). Ziele LCP < 2,5 s und CLS < 0,1 sind vorher wie nachher erfüllt. INP lässt sich mit Lighthouse-Navigation nicht messen.

**Seitenlänge bei 390 × 844** (gleicher Nutzer): /training 1621 px → 1141 px (1,9 → 1,4 Bildschirmhöhen), /progress 2825 px → 2422 px, /today unverändert 983 px.

## Tests
Alle auf diesem Branch (bfb8963) in der Cloud-Umgebung ausgeführt:
- `pnpm typecheck`, `pnpm lint`, `pnpm build`: grün.
- Unit (`pnpm test`): 529 grün, davon neu u. a. `trainingState` (11), Dubletten (7), Gewichtstrend (3), Wochengrenzen inkl. Zeitumstellung.
- Integration (`pnpm test:integration`, lokales Supabase inkl. RLS): 58 grün.
- E2E (Playwright, Projekte Handy, kleines Handy, Desktop): 126 grün. Im ersten Gesamtlauf schlugen 10 Tests fehl, weil sie alte Texte und Knöpfe erwarteten („Ziel“, Planname als Überschrift, „Dein Kalorienziel“ doppelt); Tests angepasst und diese 10 einzeln wiederholt. Foto-Scan (5 Tests) separat mit Mock-Server, wie bisher.
- Rundgang mit Screenshots (390 × 844, dunkel) über Heute, Training, Pläne, Editor, Fortschritt, Ernährung, Profil: nur Browser-Emulation, kein echtes iPhone, keine echte Kamera, keine echte Offline-Synchronisierung auf einem Gerät.

## Offen / nicht prüfbar
- Kein Test auf echtem iPhone (nur Emulation iPhone SE / Pixel 7 in Chromium).
- Live-Prüfung nach dem Deploy über den eingebauten Browser, sofern Jasons Rechner erreichbar ist; die Cloud-Umgebung erreicht `*.vercel.app` nicht.
- Übungsbilder, Mesozyklus mit geplanter Entlastungswoche, Scheibenrechner (aus `FOCUS_AUDIT.md`) weiter offen.
