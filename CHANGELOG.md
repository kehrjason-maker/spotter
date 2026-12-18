# Changelog

Alle für Nutzer sichtbaren Änderungen. Datum = Veröffentlichung in Produktion (Europe/Berlin).

## 2026-12-18 – Gewicht: Statistik und Logbuch
- „Fortschritt · Gewicht“ hat eine Statistik-Karte: Verlauf (Linie = gleitender Durchschnitt, Punkte = Messungen) und Kacheln für Höchstwert und Tiefstwert (mit „vor X Tagen“), Trend und Änderung pro Woche. Der letzte Wert steht weiter groß darüber.
- Die Einträge sind jetzt ein Logbuch nach Monaten: Datum mit Wochentag, Gewicht, gleitender Durchschnitt und Wochenrate als Pfeil (↑/↓). Grün heißt in Richtung deines Ernährungsziels, gelb entgegen, grau ohne Ziel oder bei Halten. Löschen mit „Rückgängig“ bleibt.
- Fix: Wer direkt nach dem Öffnen der Lebensmittelsuche tippte, bekam manchmal den gemerkten Suchbegriff doppelt („HaferflockenHaferflocken“).

## 2026-12-18 – Training ohne Startbereich oben
- Auf Wunsch entfernt: der Bereich „Nächste Einheit … starten“ mit Fortschrittsbalken, „Andere Einheit wählen“ und „Freies Training starten“ oben auf „Training“. Unter dem Datum folgt direkt der Wochenkalender.
- Einheiten starten über ihre Karte (Tagesansicht → „Training starten“); die nächste ist weiter mit „Als Nächstes“ markiert, der Kalender zeigt „Nachholen“/„Verpasst“.
- Ein offenes Training erscheint oben weiterhin zum Fortsetzen. „Freies Training starten“ steht wieder in den Schnellzugriffen unter dem Plan. Ohne Plan bleibt die Auswahl „Wie möchtest du starten?“.

## 2026-12-18 – Drei Tabs: Training, Ernährung, Fortschritt
- „Heute“ ist kein eigener Tab mehr. Spotter startet auf „Training“; alte Links, Lesezeichen und die installierte App (`/today`) landen automatisch dort.
- Oben auf „Training“ steht genau eine Hauptaktion: „Training fortsetzen“, wenn eine Einheit offen ist (auch von einem anderen Gerät), sonst die heute geplante Einheit, sonst eine offene Einheit „nachholen“. Am Ruhetag steht „Heute ist nichts geplant“ mit der nächsten Einheit. „Freies Training starten“ und „Andere Einheit wählen“ sind darunter, grau.
- Der Kalender nennt vergangene, nicht trainierte Einheiten „Verpasst“ und die eine, die als Nächstes ansteht, „Nachholen“ (gelber Ring).
- „Fortschritt“ hat oben „Kraft | Gewicht“. Gewicht zeigt den letzten Wert groß, „+ Gewicht eintragen“, den Verlauf und alle Einträge. Ziele und Trainingsbericht liegen unter „Kraft“.
- Im Training steht am aktuellen Satz „Letztes Mal 80 kg × 8“ und, wenn Spotter ein Ziel ableiten kann, „Ziel heute 82,5 kg × 8“. Ohne Vergleichsdaten steht dort ehrlich „Erstes Mal“.
- „Rückgängig“ bleibt nach dem Abhaken 8 Sekunden sichtbar (vorher 4). Nach Neuladen oder App-Wechsel öffnet das Training wieder bei der zuletzt angesehenen Übung.
- Speicherzustand: „Wird synchronisiert …“ während der Übertragung; „Offline“ nur noch, wenn das Gerät wirklich kein Netz hat. Andere Übertragungsfehler heißen „Noch nicht übertragen – wird wiederholt“.
- Planeditor: „RIR 2“ heißt jetzt „2 Wdh. übrig“ mit Erklärung am Feld; Aufwärmsätze, Satzart und Notiz stehen unter „Weitere Optionen“; nicht trainierte Muskeln erscheinen gebündelt in einem Hinweis.
- Ernährung: Suchbegriff und Filter bleiben beim Zurückgehen (Detail, andere Erfassungsart, Übersicht, Neuladen) für Tag und Mahlzeit erhalten; nach dem Speichern startet die Suche wieder leer.
- Anatomische Übungsbilder, ihre Zuordnung und Darstellung sind unverändert. Keine Datenbankänderung.

## 2026-12-17 – Ernährung 2.0
- Neue Ernährungsübersicht: Tag per Kalender oder Pfeilen wählen, „Heute“ springt zurück. Gegessen, verbleibend und verbrannt getrennt, Makros mit Ziel und Balken. Verbrannte Kalorien zählen nur zum Budget, wenn du das unter „Ziele und Einstellungen“ einschaltest.
- Jede Mahlzeit hat ihr eigenes Plus und öffnet direkt die Erfassung. Dort mehrere Lebensmittel mit Plus antippen (Haken, Zähler) und am Ende einmal speichern: „3 Lebensmittel speichern · 640 kcal“. Die Auswahl bleibt beim Suchen, beim Wechsel zu Barcode, Foto oder Sprache und beim Schließen erhalten.
- Suche mit letzten Suchen, Favoriten, Filtern (Eigene, Grundlebensmittel, Produkte) und Sortierung (Häufig, Zuletzt, Favoriten, Relevanz); Ergebnisse laden beim Scrollen nach.
- Mahlzeit antippen: Übersicht mit Nährwerten, „Bearbeiten“ zum Auswählen, Löschen (mit Rückgängig), Kopieren auf einen anderen Tag oder eine andere Mahlzeit und „Als Mahlzeit speichern“.
- Neue Tagesanalyse („Details“), Wasser mit Glasgröße und Ziel, Aktivitäten und Schritte (ehrlich ohne automatische Anbindung), Tagesnotiz mit Befinden.
- Datenbankänderung: Migration `20261217000001_nutrition_2.sql`.

## 2026-12-16 – Training 2.0, Teil 4: Entlastungswoche und Trainings als CSV
- Neue Entlastungswoche: im Planmenü, im Menü der Tagesansicht oder direkt aus dem Ermüdungshinweis starten. Für 7 Tage gelten halbe Satzzahl, gleiches Gewicht wie zuletzt, 2 Wiederholungen weniger und 2 Wiederholungen mehr in Reserve. Spotter belegt die Sätze entsprechend vor; du kannst wie immer überschreiben.
- Training, Tagesansicht und Heute zeigen die laufende Entlastungswoche an. „Vorzeitig beenden“ ist jederzeit möglich.
- Trainings in der Entlastungswoche zählen nicht für die Progression: keine neuen Empfehlungen, offene bleiben bestehen, und der Ermüdungshinweis vergleicht danach nur neue Trainings.
- Trainingsverlauf als Tabelle herunterladen („CSV“ im Verlauf oder „Trainings als Tabelle“ im Profil): eine Zeile je Satz, passend für Excel und Numbers.
- Datenbankänderung: Migration `20261216000001_deload_weeks.sql`.

## 2026-12-16 – Training 2.0, Teil 3: Plan generieren und Scheibenrechner
- „Plan generieren“ ist ein eigener Assistent mit 4 Schritten (Ziel, Training, Schwerpunkte, Vorschau), vorbelegt mit deinen Angaben. Körperdaten, Gewicht und Ernährungsziel bleiben dabei unverändert.
- Die Vorschau zeigt Tage, Sätze pro Woche, Dauer, eine Muskelkarte der ganzen Woche, alle Übungen mit Bild und die Begründung. Danach: „Plan aktivieren“, „Nur speichern“ oder „Bearbeiten“ (öffnet den Vorschlag im Planeditor, gespeichert wird erst dort).
- Neuer Scheibenrechner bei Langhantel- und SZ-Übungen: zeigt, welche Scheiben pro Seite auf die Stange gehören, nennt das nächste machbare Gewicht, wenn es nicht genau aufgeht, und übernimmt das Gewicht in den nächsten Satz. Stange und vorhandene Scheiben lassen sich einstellen.
- Behoben: „Angaben ändern“ hat bei unverändertem Gewicht einen Gewichtseintrag für heute angelegt.
- Keine Datenbankänderung.

## 2026-12-16 – Training 2.0, Teil 2: Übersicht, Tagesansicht und Planeditor
- Training beginnt mit einem Wochenkalender Mo–So: heute hervorgehoben, Punkte für erledigte, teilweise und geplante Tage. Wischen oder Pfeile blättern durch die Wochen, ein Tag zeigt seine Trainings.
- Unter dem Plannamen („Woche 3“) stehen alle Trainingstage als Karten mit Übungsbildern, Status und Dauer; die nächste Einheit ist grün umrandet. Die ganze Karte ist antippbar, doppelte Start-Knöpfe sind weg.
- Neue Tagesansicht: Übungen, Arbeitssätze, Dauer, Muskelkarte (vorne und hinten) und alle Übungen mit Vorgabe und Empfehlung. „Training starten“ sitzt unten, Zurück-Geste schließt sie.
- Planeditor neu: Tage als Tabs, Werte (Sätze, Wiederholungen, RIR, Pause) direkt an der Übung antippbar, Übungen und Tage per Ziehen umsortieren, mehrere Übungen auf einmal ändern, Tage duplizieren. „Speichern“ steht fest unten, „Abbrechen“ fragt bei Änderungen nach.
- „Neuer Plan“: generieren, leer selbst erstellen oder importieren. Nicht aktive Pläne lassen sich löschen; abgeschlossene Trainings bleiben erhalten.
- Keine Datenbankänderung.

## 2026-12-16 – Training 2.0, Teil 1: neuer Trainingsmodus
- Im Training steht jetzt immer eine Übung groß im Mittelpunkt. Oben zeigt eine Leiste alle Übungen als Bild: erledigte mit Haken, angefangene mit Punkt. Antippen wechselt sofort.
- Nach dem Haken erscheint „Satz erledigt · Rückgängig“, die Pause startet, und nach dem letzten Satz einer Übung springt Spotter zur nächsten offenen Übung (im Supersatz abwechselnd).
- Vorschläge sind grau, eigene Eingaben weiß, erledigte Sätze grün. Neu: geschätztes 1RM je Satz; RIR lässt sich abschalten.
- Unter den Sätzen steht „Letztes Training“ mit Datum, Sätzen, 1RM und deinem Rekord, darunter der Verlauf der letzten Einheiten, ohne das Training zu verlassen.
- Die Pause sitzt unten im Daumenbereich: ±15 s, anhalten, neu starten, überspringen.
- Ein Menü für alles Seltene: Name und Startzeit ändern, RIR, Ton und Vibration, pausieren, zurücksetzen, abbrechen.
- Reihenfolge der Übungen per Ziehen (am Griff oder lang drücken) oder Pfeilen. Sheets lassen sich nach unten wegwischen.
- Keine Datenbankänderung.

## 2026-12-13 – Audit 3: Fehler im Trainingsalltag behoben
- Wer seinen Plan mitten in der Woche anlegt, sieht die erste Einheit als „Deine erste Einheit“ statt als verpasst.
- Bestätigungslink in einem anderen Browser geöffnet: Spotter meldet „E-Mail bestätigt, bitte anmelden“ statt „Link ungültig“.
- Uhrzeiten im Trainingsverlauf stimmen (vorher eine Stunde zu früh).
- Training: Aufwärmsätze passen sich dem eingetragenen Arbeitsgewicht an; ausgelassene Aufwärmsätze halten den Fokus nicht mehr fest; der Beenden-Dialog sagt vorher, ob das Training als vollständig oder teilweise gespeichert wird; ein offenes Training von einem anderen Gerät lässt sich direkt fortsetzen.
- Trainingsseite: Wochenleiste zeigt geplante und erledigte Tage, „Als Nächstes“ und „Übersprungen“ an den Einheiten, Verlauf mit Statussymbol.
- „Einheit wechseln“ auf Heute funktioniert wieder; der Wochenbericht bleibt beim Wechsel der Woche offen; Progressionshinweise nennen die vorbelegten Wiederholungen.
- Keine Datenbankänderung.

## 2026-12-13 – Einheitliches Design in allen Tabs
- Heute, Ernährung, Fortschritt und Profil sehen jetzt aus wie „Training“: Datum oder Bereich über einer großen Überschrift, fette Bereichstitel, „Mehr ›“-Links rechts und Listen mit Symbolen.
- Ernährung: Frühstück, Mittagessen, Abendessen und Snacks stehen in einer gemeinsamen Liste mit eigenem Symbol; leere Mahlzeiten sind kompakt, „Wie gestern“ steht direkt in der Zeile.
- Fortschritt: Schnellzugriffe auf Trainingsverlauf, Übungsbibliothek, Körpergewicht und Ziele; die Übungsdetails zeigen die Übungsbilder.
- Profil: Einstellungen, Feedback, Datenexport und Rechtliches als übersichtliche Liste mit Symbolen.
- Keine Datenbankänderung; Tabwechsel so schnell wie bisher.

## 2026-12-13 – Kleine Bilder bei jeder Übung
- Jede Übung zeigt ein kleines Bild: in der Übungsbibliothek, bei der Übungsauswahl und den Alternativen, auf „Training“, in den Plänen, im Plan-Builder, in der Planvorschau, im Training selbst und in der Trainingsauswertung. Auf der Übungsseite steht es groß neben dem Namen.
- Die Bilder sind eigene, einheitliche Piktogramme von Spotter: Sie zeigen das Bewegungsmuster (z. B. Bankdrücken, Kniebeuge, Rudern) mit dem passenden Gerät; die Hauptmuskeln sind hell hervorgehoben. Ein Piktogramm steht für die Art der Bewegung, nicht für jede Variante im Detail.
- Eigene Übungen ohne Bewegungsmuster bekommen eine stehende Figur, an der die trainierten Muskelgruppen hervorgehoben sind.
- Keine Fotos aus fremden Quellen: Bei den Fotos der Free Exercise DB ist die Herkunft nicht belegt. Die Bilder werden direkt mitgezeichnet, ohne Nachladen; Tabwechsel bleiben so schnell wie bisher. Keine Datenbankänderung.

## 2026-12-10 – Plan-Import: leichter finden, klar aktivieren, direkt starten
- „Plan importieren“ steht direkt unter „Dein Plan“ auf der Trainingsseite und oben in „Meine Pläne“ (nicht mehr im ⋯-Menü).
- Nach der Vorschau gibt es zwei klare Knöpfe: „Speichern und aktivieren“ oder „Nur speichern“. Nach dem Aktivieren landest du direkt auf „Training“ mit Bestätigung und dem neuen Plan; nach „Nur speichern“ auf der Planseite, wo du ihn aktivieren kannst. Doppeltes Tippen legt keinen zweiten Plan an.
- Fitnessstudio: keine falschen Warnungen „benötigt nicht verfügbares Equipment“ mehr (z. B. bei Hip-Thrust-Maschine, Beinstrecker, Beinbeuger). Im Homegym nennt die Warnung das fehlende Gerät. Auch passende Alternativen beim Übungstausch berücksichtigen jetzt alle Studiogeräte.
- Gesundheitliche Einschränkungen stehen in der Vorschau in einem eigenen Kasten, je Übung einmal; der Plan bleibt originalgetreu.
- Training starten: Auf „Training“ kannst du jede Einheit wählen („Andere Einheit wählen“) und direkt starten; auf der Seite des aktiven Plans hat jede Einheit einen Startknopf; „Heute“ verlinkt die Auswahl.
- Neues Konto: Wer vor dem Onboarding importiert, behält den importierten Plan (das Onboarding erzeugt dann keinen zusätzlichen Plan). Keine Datenbankänderung.

## 2026-12-10 – Ungültige Satzeingaben werden markiert statt still korrigiert
- Negatives Gewicht, RIR/RPE über 10, halbe Wiederholungen, mehr als zwei Nachkommastellen beim Gewicht oder Dauer über 3600 s werden direkt am Feld rot markiert und mit einer Meldung erklärt. Die Eingabe bleibt zum Korrigieren stehen.
- Der Satz lässt sich erst nach der Korrektur abhaken. Kein Zurückfallen auf den vorherigen Wert, kein stilles Runden (1,5 → 2) und kein Begrenzen (99 → 10) mehr.
- Die Progressionsempfehlung ignoriert Sätze mit ungültigen Werten; eine ungültige RIR-Angabe gilt als unbekannt und kann nie mehr „viel Reserve“ begründen. Keine Datenbankänderung.

## 2026-12-10 – Kraftentwicklung: Prozentwert erst ab genug Daten
- Fortschritt → Kraftentwicklung zeigt die Veränderung in % erst ab 3 vergleichbaren Einheiten, also erst dann, wenn auch ein Trend bewertet wird. Vorher steht nur „Trend ab 3 vergleichbaren Einheiten (bisher N)“, nie gleichzeitig ein Prozentwert.
- Abgebrochene Trainings zählen nicht als Vergleichswert für Trend und Veränderung. Für Häufigkeit und „bester Satz“ zählen ihre Sätze weiterhin. Keine Datenbankänderung.

## 2026-12-10 – Import: unbekannte Übungen werden eigene Übungen
- Enthält ein importierter Plan eine Übung, die Spotter nicht kennt, wird sie beim Speichern automatisch als eigene Übung angelegt, statt den Import zu blockieren. Die Vorschau zeigt sie als „Neue eigene Übung“; du kannst weiterhin eine Spotter-Übung wählen.
- Gleiche Namen werden nur einmal angelegt, auch über mehrere Tage und spätere Importe (vorhandene eigene Übungen werden wiederverwendet).
- Zielmuskeln übernimmt Spotter nur von einer ähnlichen Übung und schreibt dazu, von welcher; sonst stehen sie als „unbekannt – bitte ergänzen“ da. Keine Datenbankänderung.

## 2026-12-09 – Ruhigere Ganzkörperpläne
- Neu erstellte Ganzkörperpläne mit Einheiten ab 55 Minuten wechseln seltener die Übung: Statt einer weiteren Übung für denselben Muskel bekommt eine vorhandene Übung mehr Sätze (höchstens 3 bei Einsteigern, sonst 4).
- Wählst du bei 2 oder 3 Trainingstagen nur einen Teil der Wochentage aus, ergänzt Spotter die übrigen mit möglichst viel Abstand, auch über das Wochenende (z. B. Sonntag gewählt → Donnerstag und Sonntag statt Montag und Sonntag).
- Bestehende Pläne ändern sich nicht. Keine Datenbankänderung.

## 2026-12-08 – Closed-Beta-Kandidat 0.9.0-beta.1
- **Geschlossene Beta:** Registrierung nur mit Einladungscode (Einladungslink füllt den Code aus), Höchstzahl an Testern einstellbar. Die Prüfung passiert in der Datenbank und gilt auch für direkte Aufrufe. Bestehende Konten bleiben unverändert nutzbar.
- **Feedback geben** (Profil): Fehler, Verbesserung, fehlende Übung, fehlendes Lebensmittel, Bedienung, Performance oder Allgemeines; kurze Beschreibung, optional Details, Bereich, Screenshot (verkleinert, ohne Standortdaten) und technische Angaben nur nach Häkchen. App-Version wird automatisch angehängt. Bestätigung nach dem Senden.
- **Fehlerseite** ohne Technik, mit „Problem melden“. Technische Fehler (unbehandelte Fehler, fehlgeschlagene Synchronisierung, fehlgeschlagene Auswertung, Registrierung) werden bereinigt protokolliert – ohne Konto-ID und ohne Trainings-, Körper- oder Ernährungswerte.
- **Erster Start:** Nach dem Onboarding kann die erste Einheit sofort gestartet werden, auch an einem Ruhetag. Onboarding lässt sich „Ohne Plan“ abschließen; „Heute“ bietet dann Plan erstellen lassen, importieren, selbst bauen oder freies Training.
- **Beta-Verwaltung** (`/admin`, nur Admins): Einladungscodes, Testerzahl, Funnel, D1/D7/D14-Wiederkehr, Feedback mit Status und CSV-Export, Fehlerübersicht.
- KI-Erfassung (Foto/Sprache) ist für Tester ohne Freischaltcode ausgeblendet und mit Code als „Experimentell“ gekennzeichnet.
- Profil: „Beta-Zugang“ statt Abo-Hinweis, Freischaltcode eingeklappt, App-Version sichtbar. Datenschutzhinweise und Beta-Testbedingungen ergänzt (Entwurf, rechtliche Prüfung offen).
- Sicherheit: Supabase-Advisor-Hinweise behoben (Trigger-Funktion nicht mehr per API aufrufbar, fester `search_path`), neuer Test prüft alle RLS-Policies auf Bindung an das eigene Konto. Migration 0020.

## 2026-12-08 – Training als Bild teilen
- Nach dem Training (und in jedem gespeicherten Training im Verlauf) gibt es „Als Bild teilen“: ein Bild im Story-Format mit bewegtem Gewicht, Dauer, Sätzen, Übungen, neuen Rekorden und deinem besten Satz je Übung.
- „Teilen“ öffnet das Teilen-Menü des Handys (z. B. Instagram, WhatsApp) mit einem kurzen Satz und dem Link zu Spotter; wo das nicht geht, lässt sich das Bild speichern. Das Bild entsteht auf deinem Gerät und enthält keine Körperdaten. Keine Datenbankänderung.

## 2026-12-08 – Schnellere Tabwechsel
- Heute, Training, Ernährung und Fortschritt erscheinen beim Wechseln sofort mit dem letzten Stand, ohne „Wird geladen“. Die Tabs werden schon beim Start vorgeladen.
- Ist ein Tab älter als eine Minute, aktualisiert er sich beim Zurückkehren im Hintergrund, ohne die Ansicht auszublenden.
- Nach einem Training, einem Essen, einem Gewicht oder einer Planänderung zeigen alle Tabs direkt den neuen Stand.
- Details und Messungen: `docs/TABWECHSEL.md`. Keine Datenbankänderung.

## 2026-12-07 – UX-Audit 2: Trainingsstatus, Pläne, Fortschritt
- Trainingsstatus: Ein abgebrochenes Training zählt nicht mehr als erledigt und verschiebt die nächste Einheit nicht. Heute und Trainingsseite nutzen dieselbe Logik (fortsetzen, fällige Einheit, überfällig, flexibel, Ruhetag, kein Plan). Wochenbalken: „0 von 4 Einheiten vollständig · 1 teilweise“.
- Meine Pläne: alle gespeicherten Pläne mit Ziel, Split, Tagen, Dauer, Prioritäten, Datum und Status; Vorschau vor dem Aktivieren; Umbenennen, Duplizieren, Teilen, Archivieren. Generierte Pläne heißen nach ihrer Struktur.
- Plan bearbeiten ändert den bestehenden Plan ohne „(angepasst)“; „Nur speichern“ oder „Speichern und aktivieren“. Notizen, Satztyp und Startgewicht gehen beim Bearbeiten nicht mehr verloren.
- Trainingsseite: ein Startknopf für die nächste Einheit, kompakte Einheitenliste („6 Übungen · 18 Sätze · ca. 55 min“), Übungen erst beim Aufklappen. Planerklärung mit höchstens drei Kernaussagen, Hinweise gruppiert.
- Editor: Sätze und Wiederholungen direkt, Details (RIR, Pause, Aufwärmen, Notiz, Ersetzen, Supersatz, Verschieben) eingeklappt; mehrere Übungen auf einmal hinzufügen.
- Fortschritt startet mit der laufenden Woche, Auswahl Diese Woche / Letzte Woche / 30 / 90 Tage. Wochen richten sich nach deiner Zeitzone. Satzzahlen widerspruchsfrei („X von Y geplanten Arbeitssätzen“), Muskelbelastung mit direkt/indirekt erklärt, abgebrochene Einheiten getrennt.
- Ernährung: Mahlzeit beim Eintragen immer sichtbar und änderbar; Zielherleitung unter „Wie wird mein Ziel berechnet?“. Foto-Erfassung wird nur gezeigt, wenn sie eingerichtet ist.
- Texte: ehrlicher Gewichtstrend-Hinweis statt „Noch etwa 13 Tage“, Einzahl („1 Eintrag“), „Ziel hinzufügen“.
- Übungen: 5 Dubletten zusammengeführt (alte Einträge, Verlauf und Rekorde bleiben erhalten), falsche Synonyme korrigiert, neu: Seal Row, Pendlay Row, Meadows Row, Landmine Press, T-Bar-Rudern (Maschine).
- Details: `docs/UX_AUDIT_2.md`. Datenbank: Migration 0017 (neue Übungen, Stammdatenpflege, rein additiv).

## 2026-12-07 – Ruhigeres Design für „Heute“ und Training
- „Heute“ zeigt oben genau eine Hauptaktion: die nächste Einheit als großen Knopf („PULL starten“) oder, wenn ein Training läuft, nur „Training fortsetzen“. Ein auf einem anderen Gerät nicht beendetes Training steht kompakt darunter und verdrängt den Start nicht mehr. „Freies Training starten“ ist ein zurückhaltender Textknopf. Wochenfortschritt als Segmente. Gewichts-Einordnung steht direkt beim Gewicht statt in einer eigenen Karte; „Speichern“ beim Gewicht ist nicht mehr grün.
- Training: Der aktuelle Satz ist hervorgehoben (größere Zahlen, grüner Rahmen, großer Haken) und rückt nach dem Abhaken in die Bildschirmmitte, damit er über dem Pausentimer bedienbar bleibt. „− Satz“ entfällt (Satz entfernen steht im Satzmenü über die Satznummer, zusammen mit Satztyp und „Satz wieder öffnen“). „Beenden“ wird erst grün, wenn alle Sätze erledigt sind.
- Pausentimer: größere, gleich breite Ziffern, Fortschrittsbalken, flachere Leiste.
- Einheitliche Buttons (Grün nur für die wichtigste Aktion, Sekundärknöpfe ohne Rahmen, kleinste Knöpfe 40 px hoch, kurzes Drück-Feedback nur ohne „Bewegung reduzieren“), Eingabefelder mit Fokusring, gleich breite Ziffern in allen Zahlenfeldern.
- Trainingsseite: nur die nächste Einheit startet grün, einzelne Tage zurückhaltend; nicht beendetes Training kompakt.
- Ernährung: „Lebensmittel suchen“ und „Barcode scannen“ direkt unter der Tagessumme; der Hinweis zur Foto-Erfassung ist eine kurze Zeile.
- Fortschritt: Diagramme nennen ihre Einheit („Werte in kg“); bei zu wenigen Daten steht, was fehlt („Trend ab 3 vergleichbaren Einheiten (bisher 1)“).
- Keine Datenbankänderung.

## 2026-12-07 – Bedienwege aus dem Live-Test
- „Heute“ bietet bei flexiblen Plänen (Tage ohne festen Wochentag) die nächste Einheit als Hauptknopf an, statt „Ruhetag · 0/0“. Reihenfolge: nach der zuletzt trainierten Plan-Einheit, diese Woche erledigte Tage werden übersprungen. „Freies Training starten“ bleibt als zweite Option. Wochenfortschritt zählt flexible Tage mit (auch im Wochenrückblick), die Trainingsseite zeigt dieselbe nächste Einheit.
- Satz-Haken hakt nur ab: ein Doppelklick lässt den Satz erledigt. Wieder öffnen über „Satz wieder öffnen“ im Satzmenü (Satznummer oder später erneut auf den Haken tippen).
- Schnellzugriffe „Eintragen“ und „Barcode“ öffnen bei jedem Klick das richtige Fenster, auch nach mehreren Seitenwechseln. Ursache: Next.js hält verlassene Seiten versteckt am Leben; das Fenster wurde nur beim ersten Besuch geöffnet, ein offenes Modal konnte versteckt hängen bleiben.
- Foto-Erfassung zeigt schon vor dem Tippen, ob sie nutzbar ist („noch nicht verfügbar“ mit Grund, bzw. „Code nötig“). „Essen manuell eintragen“ öffnet direkt die manuelle Eingabe.
- Nach dem Training: „Gespeichert · wird synchronisiert“, danach automatisch zur Auswertung. Eine Warnung erscheint nur bei echtem Problem (offline, Anmeldung abgelaufen, Übertragung fehlgeschlagen).
- Keine Datenbankänderung.

## 2026-12-07 – Fokus auf Training (Runde 1)
- Trainingspläne nutzen die angegebene Zeit: keine 30-Minuten-Tage mehr bei 5–6 Trainingstagen; Arme, Waden und Bauch bekommen auch bei knapper Zeit mindestens eine Übung pro Woche.
- Bein-/Unterkörpertage enthalten Beinbeugen; Fortgeschrittene bekommen keine unterstützten Klimmzüge; Kraftpläne enthalten Kniebeuge, Bankdrücken, Kreuzheben und Schulterdrücken.
- Empfehlungen: Passt ein neues Gewicht klar nicht (3 oder mehr Wiederholungen außerhalb des Bereichs), rechnet Spotter das passende Gewicht über das geschätzte 1RM aus.
- Trainingsseite kompakter, Zusammenfassung zeigt das Ergebnis zuerst, vorbelegte Werte im Training sind bis zum Abhaken gedämpft.
- KI-Coach-Hinweis und der Foto-Knopf auf „Heute“ sind ausgeblendet (Foto-Erfassung weiter in der Ernährung).
- Details und Bewertung: `docs/FOCUS_AUDIT.md`. Keine Datenbankänderung.

## 2026-12-07 – Foto-Erfassung per Freischaltcode
- Essen fotografieren ist nur nach Einlösen eines Freischaltcodes nutzbar (im Scanner oder im Profil unter Mitgliedschaft).
- Datenbank: Migration 0016.

## 2026-12-07 – Essen fotografieren
- Neu: Mahlzeit fotografieren und die KI die Bestandteile erkennen lassen. Mengen werden als Schätzung mit Bereich gezeigt, Nährwerte rechnet Spotter aus geprüften Referenzdaten.
- Rückfragen zu verstecktem Öl, Soße oder Zucker; Portionen per Klein/Mittel/Groß oder gewogenem Gewicht; Korrekturen in eigenen Worten („200 g Reis“, „ohne Öl“, „Pute statt Rind“).
- Einstieg auf der Startseite („Foto“), oben in der Ernährung und im Hinzufügen-Blatt. Startseite: Knöpfe heißen jetzt „Eintragen“, „Foto“, „Barcode“.
- Profil: Einwilligung zur Foto-Analyse und Personalisierung verwalten, Scan-Verlauf löschen. Datenschutzhinweise ergänzt.
- 96 weitere Grundlebensmittel aus USDA FoodData Central (u. a. gegarte Varianten, Getränke, Öle).
- Datenbank: Migration 0015.

## 2026-12-07 – Schneller und direkter
- Fortschritt öffnet ohne Ruckeln: neues, schlankes Diagramm statt der bisherigen Diagrammbibliothek (auch im Übungsverlauf). Antippen zeigt Datum und Wert.
- Seiten laden ihre Daten parallel statt nacheinander (Ernährung spürbar schneller).
- Gewicht: neuer Wert erscheint sofort; Löschen in der Liste ist sofort sichtbar und 6 Sekunden rückgängig machbar. Liste zeigt die 7 neuesten Einträge, ältere auf Wunsch.
- Training: nur die nächste Einheit zeigt ihre Übungen ausgeklappt, die Planverwaltung steht unter den Trainingstagen. „Offenen Satz entfernen“ heißt jetzt „− Satz“.
- Ernährung: „Wie gestern“ bleibt auch auf kleinen Handys in einer Zeile.
- Kraftentwicklung: kompaktere Zeilen, Übungsnamen weniger abgeschnitten.

## 2026-12-07 – Plan-Import ohne Nacharbeit
- Alpha-Progression-Pläne werden deutlich zuverlässiger zugeordnet: typische Bezeichnungen (z. B. „Schulterdrücken im Sitzen · Multipresse“, „Trizepsdrücken untergriff · Kabelzug“, „Latzug eng mit Neutralgriff“) und Griffangaben werden erkannt. Ein echter Plan mit 35 Übungen wird jetzt vollständig ohne Nacharbeit übernommen.
- Neu in der Bibliothek: Trizeps-Kickback am Kabel, Spider Curl mit Kurzhanteln (909 Übungen).
- Nicht zugeordnete Übungen direkt beim Import als eigene Übung anlegen, vorausgefüllt mit Name, Ausstattung und Zielmuskeln; gilt für alle Tage mit dieser Übung.
- Eine selbst gewählte Übung gilt als geprüft und wird nicht mehr als „bitte prüfen“ markiert.
- „Andere Übung suchen“ im Import übernimmt die gewählte Übung wieder zuverlässig.
- Hinweise zur Quelle kompakt, ohne Doppelungen und eingeklappt.
- Datenbank: Migration 0014 (nur zwei neue Übungen).

## 2026-12-07 – Training First
- Training: Spalte „Vorher“ jetzt auch auf dem Handy direkt neben den Eingaben.
- Gewicht eines Satzes ändern übernimmt es für die folgenden offenen Sätze derselben Art (nichts wird ohne Abhaken gespeichert).
- Aufwärmsätze werden aus dem eingetragenen Arbeitsgewicht vorbereitet (40–85 %), nie aus erfundenen Startwerten.
- Neue Satztypen Top-Satz und Back-off-Satz, Auswahl über ein Menü beim Antippen der Satznummer. Drop- und Aufwärmsätze verfälschen weder Rekorde noch Progression.
- Hinweis „Tippfehler?“ bei unplausibel hohem Gewicht; unplausible Rekorde werden nicht gewertet.
- Kleinste Gewichtsstufe je Übung einstellbar (z. B. 1 kg an Kurzhanteln); Empfehlungen runden darauf.
- Progression: mit RIR-Angabe im Ziel wird schon nach einer Einheit gesteigert; Verlauf wird bewertet (Fortschritt, schlechter Tag, Abfall, Stagnation, Schwankung) mit Begründung.
- Trainingsseite zeigt je Übung die Empfehlung für das nächste Mal.
- „Diese Einheit wiederholen“ im Trainingsverlauf.
- Übertragung: automatische Wiederholung nach Netz- oder Serverfehler (5 s bis 2 min) und sofort beim Zurückkehren in die App.
- Plan-Generator 1.2.0: freie Zeit wird mit zu kurz gekommenen Muskeln gefüllt (Waden und Bauch fallen bei Prioritäten nicht mehr weg); Begründung vergleicht mit einem Plan ohne Prioritäten.
- Plan-Builder: Trainingstag duplizieren.
- Fortschritt: Kraftentwicklung je Übung (geschätztes 1RM, gekennzeichnet), Trainingsziele (Gewicht, Wiederholungen, Einheiten pro Woche, Muskelfrequenz, Kraft halten), Wochenrückblick trennt direkte und indirekte Sätze.
- 16 gängige Studiogeräte ergänzt (z. B. Pendulum Squat, Hip-Thrust-Maschine, Iso-Lateral-Rudern), 907 Übungen.
- Beta-Feedback im Profil.
- Datenbank: Migration 0013 (nur additiv).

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
