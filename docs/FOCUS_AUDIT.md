# Fokus-Audit: Spotter als Trainingstracker

Stand: 2026-12-07 (abends). Auftrag von Jason: „Strategischer Neustart“. Spotter konzentriert sich auf vier Kernbereiche
(Trainingstracking, Planerstellung, Progression, Design/Bedienung). Nebenfunktionen (KI-Coach, KI-Essensanalyse,
Ernährung, Integrationen, Gamification) werden nicht weiterentwickelt.

Grundlage dieser Bestandsaufnahme sind **eigene Beobachtungen**, nicht die Selbstbewertungen aus `AUDIT.md`:
- Kernabläufe als neuer Nutzer auf 390 × 844 px mit Playwright durchgespielt (Onboarding → Plan → Training → Abschluss → zweites Training), jeweils mit Screenshot.
- Plangenerator mit fünf Profilen ausgewertet (3×60 Fortgeschritten, 4×60 mit Arm-/Brustpriorität, 5×75 Erfahren mit Gesäßpriorität, 3×45 Einsteiger Kraft, 6×60 mit Schulterpriorität).
- Progressions-Engine und Trainingsmodus im Code gelesen und mit den echten Empfehlungen aus dem Durchlauf verglichen.

## Kurzfazit (ohne Beschönigung)

Die Satzerfassung selbst ist solide: Training startet in 1 Tap, ab dem zweiten Training ist jeder Satz mit 1 Tap
erledigt, Pausentimer und Aufwärmsätze laufen, Speichern dauert lokal unter 0,2 s, Offline und Fortsetzen sind gebaut
und getestet. Die bisherigen Bewertungen von 8–8,5 waren trotzdem zu hoch, weil die drei Dinge, an denen ein
erfahrener Nutzer Qualität erkennt, sichtbar schwächeln:

1. **Der Plangenerator erzeugt erkennbar unausgewogene Pläne.** Bei 6 × 60 Minuten dauert „Pull B“ 28 Minuten mit drei Übungen. Bei 3 × 60 Minuten gibt es 14 Sätze Latissimus, aber 4 Trizeps, 1 Wade und 0 Bauch. Ein Kraftplan enthält weder Kreuzheben noch Schulterdrücken. Ein Fortgeschrittener bekommt „Klimmzüge“ und „Klimmzüge (unterstützt)“ im selben Plan.
2. **Die Progression reagiert auf einen klar falsch gewählten Startwert nicht.** Wer beim Seitheben (12–20) nur 8 Wiederholungen schafft, bekommt „Halte das Gewicht“. Wer 20 statt 6–10 Wiederholungen schafft, soll es „noch einmal bestätigen“. Beides wirkt willkürlich.
3. **Die Oberfläche zeigt zu viel gleichzeitig.** Die Trainingsseite ist auf dem Handy etwa 2.700 px lang (drei aufgeklappte Tage, fünf Planknöpfe, Volumenliste). Die Zusammenfassung nach dem Training beginnt mit einem großen Check-in-Formular statt mit dem Ergebnis. Im Trainingsmodus steht die letzte Leistung doppelt (Zeile „Letztes Mal“ und Spalte „Vorher“).

## Funktioniert zuverlässig (selbst geprüft)
- Training starten aus „Heute“ oder „Training“: 1 Tap, Trainingsbildschirm nach ca. 0,4 s.
- Satz abhaken mit vorbelegten Werten: 1 Tap (zweites Training: 23 Taps für 23 Sätze inkl. Aufwärmen).
- Aufwärmsätze aus dem Arbeitsgewicht (30 × 8, 45 × 3 bei 60 kg), Pausentimer mit ±15 s, Pause, Überspringen.
- Speichern und serverseitige Auswertung (Status, Rekorde, Empfehlungen): ca. 0,2 s lokal.
- Lokale Speicherung, Fortsetzen nach Reload, Konflikte zwischen Geräten, Offline-Warteschlange (E2E-Tests vorhanden).

## Warum heute noch Hevy oder Alpha Progression?
- **Hevy:** native App mit Apple-Watch- und Sperrbildschirm-Unterstützung, Übungsanimationen für fast jede Übung, Routinen in Ordnern, Scheibenrechner, sehr ruhige und konsistente Oberfläche. Spotter ist eine PWA, auf iOS nie getestet, ohne Übungsbilder, ohne Scheibenrechner.
- **Alpha Progression:** Pläne, die erkennbar zur Eingabe passen, Mesozyklen mit Entlastungswochen, Empfehlungen pro Satz, die man nach zwei Einheiten versteht. Spotters Generator hat die oben genannten Ausreißer, es gibt keine Zyklusplanung.
- **Wo Spotter schon mithält:** Ehrlichkeit der Empfehlungen (Begründung je Übung), Offline-Sicherheit, Import aus beiden Apps, deutsche Oberfläche.

## Priorisierte Problemliste

Schweregrad: **P0** falsche Daten/Datenverlust · **P1** untergräbt Vertrauen in eine Kernfunktion · **P2** spürbare Reibung · **P3** Feinschliff.

| # | Bereich | Problem (Beobachtung) | Ursache | Schwere |
|---|---|---|---|---|
| 1 | Plan | Freie Zeit bleibt ungenutzt: 6×60 → Push 35 min, Pull B 28 min (3 Übungen, 8 Sätze); 5×75 → Pull 29 min | Wochenziel hängt nur von der Erfahrung ab, mehr Tage verteilen dasselbe Volumen dünner; Restzeit wird nur bis zum Wunschvolumen und nur für Muskeln ohne Übung am Tag genutzt | P1 |
| 2 | Plan | 3×60: Latissimus 14,5 und oberer Rücken 14 Sätze, Trizeps 4, Waden 1, Bauch 0 | Bei knapper Zeit werden Arme, Waden und Bauch komplett auf „indirekt“ gesetzt, Rücken wird als zwei große Muskeln voll geplant | P1 |
| 3 | Plan | „Klimmzüge“ und „Klimmzüge (unterstützt)“ im selben Plan für Fortgeschrittene | Abwechslungs-Malus schiebt zur nächsten Variante, unterstützte Variante wird bei Erfahrung nicht abgewertet | P1 |
| 4 | Plan | Beinbeuger nur über zwei Varianten Rumänisches Kreuzheben (je 4 Sätze), kein Beinbeugen (4×, 6×) | Keine Regel für Kniebeugung beim Beinbeuger | P1 |
| 5 | Plan | Ziel „Kraftsteigerung“: kein Kreuzheben, kein Schulterdrücken; Kniebeuge an Tag C nur 2 Sätze | Grundabdeckung kennt kein vertikales Drücken, Kraftbonus nur für die erste Hauptübung des Tages | P1 |
| 6 | Progression | Erste Einheit weit unter dem Bereich (8 statt 12–20) → „Halte das Gewicht“ | Engine unterscheidet „knapp darunter“ nicht von „falsches Startgewicht“ | P1 |
| 7 | Progression | Weit über dem Bereich (z. B. 20 statt 6–10) → nur „bestätigen“, Steigerung um eine Stufe | Steigerung immer um die kleinste Stufe, unabhängig vom Abstand | P1 |
| 8 | Design | Trainingsseite ca. 2.700 px: alle Tage aufgeklappt, 5 Planknöpfe, Volumenliste, „Erste Einheit: Startgewicht selbst wählen“ bei jeder Übung | Alles gleichrangig dargestellt | P2 |
| 9 | Design | Zusammenfassung beginnt mit großem Check-in-Formular, Ergebnis („Für das nächste Mal“) erst weit unten | Reihenfolge | P2 |
| 10 | Training | „Letztes Mal: …“ steht zusätzlich zur Spalte „Vorher“ | doppelte Anzeige | P2 |
| 11 | Training | Vorbelegte Werte sehen aus wie eingegebene | gleiche Darstellung | P2 |
| 12 | Nebenfunktion | Profil verlinkt „KI-Coach – In Vorbereitung“ (Platzhalter, verstößt gegen CLAUDE.md) | kein Feature Flag | P2 |
| 13 | Nebenfunktion | „Heute“ zeigt Ernährung mit Foto-/Barcode-Knöpfen auf gleicher Ebene wie das Training | keine Gewichtung | P3 |
| 14 | Training | Aufwärmsätze haben doppelte Bedienhilfen-Namen („Aufwärmsatz: Gewicht in kg“ zweimal) | Label ohne Nummer | P3 |
| 15 | Fehlend | Keine Übungsbilder, Bibliotheksübungen nur englisch beschrieben | bewusst zurückgestellt | P2 (später) |
| 16 | Fehlend | Kein Scheibenrechner, keine Mesozyklen/Entlastungswochen im Plan, keine Distanzübungen | nicht gebaut | P2/P3 (später) |
| 17 | Test | Kein Test auf iPhone/Safari, kein echter Studiobesuch | kein Gerät | offen |

## Technische Schulden (nur was Kernbereiche betrifft)
- `generator.ts` (840 Zeilen) arbeitet mit vielen Nachbesserungsschritten (kürzen, auffüllen, Überschuss zurücknehmen). Ein Neuschreiben wäre riskant; die Korrekturen unten setzen gezielt an den Ursachen an.
- `workout-screen.tsx` (1.050 Zeilen) bündelt Bildschirm, Menüs, Timer und Eingabezellen. Funktioniert, sollte aber bei der nächsten größeren Änderung aufgeteilt werden.
- Nebenfunktionen (Foto-Scanner 960 Zeilen, Import 930 Zeilen) sind groß, werden aber nicht angefasst.

## Reihenfolge der Umsetzung
1. Plan: #1–#5 (größter Einfluss auf das Vertrauen in Spotter).
2. Progression: #6, #7.
3. Oberfläche: #8–#11, #14.
4. Feature Flags: #12, #13.
5. Danach (nicht in dieser Runde): Übungsbilder, Scheibenrechner, Mesozyklus mit Entlastungswoche, iPhone-Test.

Ergebnisse je Schritt stehen unten im Abschnitt „Verlauf“.

## Verlauf

### Runde 1 (2026-12-07) – Plan, Progression, Oberfläche, Feature Flags

**Behoben (Nummern aus der Problemliste)**
- #1 Restzeit: Neuer Schritt im Generator füllt jede Einheit bis zum Zeitbudget oder bis zur Obergrenze je Muskel (Basis × 1,35, Prioritäten bis zur Prioritätsgrenze; Prioritäten zuerst; nur Kernmuskeln des Tages). 6 × 60: Pull-Tage vorher 28 und 41 min, jetzt 39 und 54 min; 5 × 75: Pull vorher 29, jetzt 48 min. Kürzere Tage bleiben nur, wenn die Obergrenze erreicht ist.
- #2 Ausgewogenheit: Arme, Waden und Bauch fallen bei knapper Zeit nicht mehr auf null (mindestens eine Übung pro Woche); überschießendes Rückenvolumen wird auch bei Verbundübungen gekürzt. 3 × 60: Latissimus 14,5 → 9,5, oberer Rücken 14 → 11, Trizeps-Übung 0 → 1, Waden 1 → 4 Sätze, Bauch 0 → 2.
- #3 Unterstützte Klimmzüge nur noch für Einsteiger.
- #4 Jeder Bein-/Unterkörpertag hat Hüftstreckung **und** Beinbeugen.
- #5 Kraftziel: Kniebeuge, Bankdrücken, Kreuzheben (einmal pro Woche schwer) und Schulterdrücken sind fest eingeplant, bis zu zwei schwere Hauptübungen pro Tag, schwere Sätze stehen vorn, Rudern bleibt bei 6–10.
- #6/#7 Progression: Liegt die erste Einheit mit einem neuen Gewicht mindestens 3 Wiederholungen unter dem Bereich, oder liegen alle Sätze mindestens 3 über dem Bereich, rechnet Spotter über das geschätzte 1RM auf die Bereichsmitte um (Beispiel: Seitheben 12–20 mit 8 Wdh. → statt „halten“ jetzt „48 kg × 16“ bei 60 kg Ausgang). Ein schlechter Tag mit bekanntem Gewicht senkt weiterhin nicht.
- #8 Trainingsseite: Tage zeigen Übungsnamen in zwei Zeilen, Details eingeklappt; zwei Planknöpfe sichtbar, Import/Teilen/Eigener Plan unter „Weitere Optionen“; Wochenvolumen im Plan-Block eingeklappt; Hinweis „Startgewicht selbst wählen“ entfernt. Seitenhöhe auf 390 px: ca. 2.790 → 1.150 px.
- #9 Zusammenfassung: Rekorde und „Für das nächste Mal“ stehen vor Vergleich, Check-in (jetzt als optional gekennzeichnet) und Details.
- #10/#11 Trainingsmodus: doppelte Zeile „Letztes Mal“ entfernt (steht in der Spalte „Vorher“), vorbelegte Werte gedämpft bis zum Abhaken.
- #12/#13 Feature Flags (`src/config/features.ts`): KI-Coach ausgeblendet (Link weg, Seite 404), Foto-Knopf auf „Heute“ ausgeblendet. Foto-Erfassung bleibt in der Ernährung erreichbar, Ernährung bleibt sichtbar. Kein Code und keine Daten gelöscht.
- #14 Aufwärm- und Drop-Sätze haben eindeutige Bedienhilfen-Namen („Aufwärmsatz 1“).

**Tests**
- Typecheck, Lint, Build grün. Unit 480 (davon 13 neu: 7 Generator-, 6 Progressionstests), Integration 58, E2E 102 auf drei Viewports (Pixel 7, iPhone SE, Desktop), alle grün.
- Zusätzlich Kernablauf als neuer Nutzer mit Screenshots (390 × 844): Onboarding 7 Schritte, Training starten 1 Tap (0,4–0,5 s), zweites Training 24 Taps für 24 Sätze, Speichern 0,15–0,2 s lokal.
- Angepasste E2E-Tests (geänderte Oberfläche, nicht abgeschwächt): Trainingsseite „Details anzeigen“, „Weitere Optionen“, „Plan anpassen“, Vorher-Spalte statt „Letztes Mal“, „Drop-Satz 1“, Coach-Link nicht mehr vorhanden, Foto-Einstieg über die Ernährung. Ein Unit-Test zur Priorisierung von +3 auf +2 Sätze gelockert, weil der neutrale Plan jetzt selbst Restzeit nutzt; dafür neue Bedingung „Priorität erreicht ≥ 90 % ihres Ziels“.

**Verbleibende Schwachstellen**
- Generator bleibt regelbasiert: 3 × 60 erzeugt Tage mit 8–9 Übungen, teils nur 2 Sätze je Übung; bei Schulterpriorität landet hintere Schulter auch am Beintag; keine Mesozyklen oder geplanten Entlastungswochen.
- RIR wird im Training selten eingetragen; ohne RIR steigert Spotter erst nach zwei Einheiten.
- Keine Übungsbilder/-animationen, Bibliotheksübungen nur englisch beschrieben, kein Scheibenrechner.
- Nie auf einem iPhone getestet, kein echter Studiobesuch.
- Schwellen (Obergrenze × 1,35, 3 Wiederholungen Abstand) sind Produktannahmen, nur mit erzeugten Daten geprüft.

### Bewertung (1–10, eigene Einschätzung nach Beobachtung, keine Nutzerstudie)
| Bereich | Vorher | Nachher | Begründung |
|---|---|---|---|
| Trainingstracking | 7,5 | 8 | 1 Tap pro Satz, Offline, Fortsetzen, Aufwärmen, Timer funktionieren; jetzt ohne Doppelanzeige und mit klarer Vorbelegung. Fehlen: Scheibenrechner, Übungsbilder, native Uhr/Sperrbildschirm, iPhone-Test |
| Trainingsplanerstellung | 5,5 | 7 | Die sichtbaren Ausreißer (28-min-Tage, 0 Sätze Arme, unterstützte Klimmzüge, Kraftplan ohne Kreuzheben) sind behoben und mit Tests gesichert. Fehlen: Mesozyklus, Entlastungswoche im Plan, Prüfung durch echte Trainierende |
| Progression | 6,5 | 7,5 | Klar falsche Startgewichte werden nachvollziehbar umgerechnet; Begründung je Übung. Schwäche: hängt an RIR-Eingaben, Schwellen nicht mit echten Verläufen validiert |
| Design | 6 | 6,5 | Konsistente Farben und Abstände, Trainingsseite deutlich ruhiger. Weiterhin generisch wirkend, keine Bilder, Zusammenfassung lang |
| Benutzerfreundlichkeit | 6,5 | 7 | Weniger Scrollen und weniger Knöpfe; Onboarding mit 7 Schritten (inkl. Ernährung) bleibt lang für einen Trainingstracker |
| Stabilität | 8 | 8 | 102 E2E-Tests grün, Offline/Konflikte getestet; kein iPhone, kein Lasttest |

Die frühere Selbstbewertung (Trainingsmodus 8,5, Planerstellung 8, Progression 8,5) war zu hoch, weil sie auf Funktionsumfang statt auf geprüften Ergebnissen beruhte.

### Design-Runde (2026-12-07) – „Heute“ und Training
Auftrag: hochwertiger, sportlicher Gym-Tracker; beim Öffnen sofort klar, was als Nächstes dran ist. Vorher-/Nachher-Screenshots: `/mnt/project-files/reports/design-heute-workout/`.

Entfallen oder zusammengeführt:
- „Heute“: eigene Banner-Zeile „Laufendes Training“ plus Start-Knopf → ein Knopf „Training fortsetzen“. Nicht beendetes Training (anderes Gerät): große Karte mit zwei Knöpfen über der Einheit → eine Zeile unter dem Start. Pfeil-Link zur Einheit und separater Start → Titel ist der Link, Start ist der einzige grüne Knopf. Hinweis-Karte mit Glühbirne → eine Zeile beim Gewicht. Fortschrittsbalken ohne Beschriftung → Segmente mit „0 / 3 diese Woche“.
- Training: „− Satz“ entfällt (im Satzmenü als „Diesen Satz entfernen“). Satzmenü heißt „Satzoptionen“ (Typ ändern, wieder öffnen, entfernen). „Beenden“ nicht mehr dauerhaft grün.
- Trainingsseite: grüne Start-Knöpfe je Tag → nur die nächste Einheit grün; Karte „Freies Training“ → ein Knopf mit Erklärzeile.
- Ernährung: Foto-Hinweis als gestrichelte Karte → eine Zeile; neu direkt erreichbar: „Lebensmittel suchen“, „Barcode scannen“.

Bewusst nicht geändert: Ablauf beim Haken (1 Tipp, Doppelklick-Schutz, „Satz wieder öffnen“), Routen, Daten, Planvorschau vor Aktivierung, Spaltenlayout der Satzzeile.

Offen: Satznummer-Knopf ist auf 390 px nur 28 × 40 px (über WCAG-Minimum 24 px, unter 44 px); Übungsbilder fehlen weiter; kein Test auf einem echten iPhone mit Bildschirmtastatur (nur simuliert).

| Bereich | Vorher | Nachher | Begründung |
|---|---|---|---|
| Design | 6,5 | 7,5 | Eine klare Hauptaktion je Bereich, weniger Flächen und Rahmen, lesbare Zahlen. Weiter ohne Bilder |
| Benutzerfreundlichkeit | 7 | 7,5 | Gleich viele Tipps in den Kernabläufen, aktueller Satz sofort erkennbar und nach der Pause sichtbar; kein Gerätetest |

### Nächste sinnvolle Prioritäten
1. Übungsbilder aus der gemeinfreien Quelle einbinden (Trainingsmodus und Bibliothek).
2. Mesozyklus mit geplanter Entlastungswoche (statt nur Hinweis).
3. Scheibenrechner im Trainingsmodus.
4. Onboarding für reine Trainingsnutzer verkürzen (Ernährungsschritt optional überspringbar).
5. iPhone-Test (Safari/PWA) und 14-Tage-Praxistest mit echten Daten.
