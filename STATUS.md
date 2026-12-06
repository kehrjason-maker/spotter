# Status

Stand: 06.12.2026 · Phase 1 und Phase 2 (Kern, Korrektur, Plan-Builder) live auf main. Iteration 1 „Alltagsnutzung" live (c3ec96d). Branch `daily-use-2-nutrition` (Ernährungstagebuch) getestet, **noch nicht live**.

## Funktioniert
- Registrierung mit E-Mail-Bestätigung, Login, Passwort zurücksetzen, Logout
- Onboarding in 7 Schritten (Entwurf übersteht Reload), nur Erwachsene ab 18
- Trainingsplan-Generator: Split nach Tagen, Volumen/Frequenz nach Muskelprioritäten, Ausschlüsse, Einschränkungen, Equipment, Zeitbudget; Begründung und Warnungen sichtbar; jede Änderung erzeugt eine neue Planversion
- Kalorien- und Makroziel mit nachvollziehbarer Herleitung (Mifflin-St Jeor bzw. Katch-McArdle, Sicherheitsgrenzen)
- Heute-Seite mit Tagesplan, Ziel und Hinweisen; Gewicht erfassen, Trend (EWMA) und Verlauf
- Übungsbibliothek (82 Übungen) mit fehlertoleranter Suche (Deutsch/Englisch, Tippfehler)
- Profil: Theme, Gutschein einlösen (serverseitig, einmalig), Datenexport (JSON), Konto löschen
- PWA: Manifest, Icons, Offline-Seite, Service Worker mit kontrolliertem Update
- **Workout-Tracking (Phase 2)**: Training aus dem Plan oder frei starten, Sätze mit Gewicht/Wdh./RIR erfassen, Aufwärmsätze, Pausentimer (±15 s, Vibration), Übungen ersetzen/hinzufügen/überspringen/umsortieren, Notizen, Bildschirm bleibt an
- **Offline**: laufendes Training liegt auf dem Gerät, übersteht Reload und Funkloch; Übertragung automatisch und idempotent, älterer Stand überschreibt nie einen neueren
- **Auswertung beim Abschluss** (serverseitig): Status über die zentrale Statuslogik (≥90 % = vollständig), persönliche Rekorde (Gewicht, e1RM, Wdh. bei Gewicht), Progressionsempfehlung je Übung mit Begründung; nächste Einheit wird damit vorbelegt; befolgt/überschrieben wird erfasst
- Trainingsverlauf, Detailansicht je Training, Verlauf je Übung, Status auf „Heute"
- Gespeicherte Trainings korrigieren (Status, Rekorde, Empfehlungen werden neu berechnet; Empfehlungen nur, wenn keine neuere Einheit existiert) oder löschen
- Eigener Plan-Builder: Tage, Wochentage, Übungen, Sätze, Wiederholungsbereich, RIR, Pause; Live-Prüfung (Fehler blockieren, persönliche Entscheidungen wie Zeitbudget oder Equipment nur als Hinweis), Dauer- und Volumenberechnung wie beim Generator; aktiven Plan als Vorlage übernehmen

## Neu in Iteration 1 „Alltagsnutzung" (live)
- Lokale Trainingsdaten und Entwürfe (Onboarding, Plan-Builder) sind je Konto getrennt; ein anderes angemeldetes Konto sieht oder überträgt sie nie (zusätzlich serverseitig geprüft)
- Nicht beendetes Training wird auf anderen Geräten angeboten („Hier fortsetzen" oder verwerfen)
- Konflikterkennung zwischen Geräten: Hat ein anderes Gerät seit dem letzten bestätigten Stand gespeichert, wird nicht überschrieben; der Nutzer wählt den gültigen Stand. Anderswo beendete Trainings werden erkannt
- Pausentimer: anhalten/fortsetzen, Signalton (abschaltbar), Überziehung wird angezeigt; keine Pause direkt vor einem Drop-Satz
- Satztyp per Antippen der Satznummer (Arbeits-, Aufwärm-, Drop-Satz); Anstrengung wahlweise als RIR oder RPE (gespeichert wird RIR)
- Alternativen beim Ersetzen nach Zielmuskeln/Bewegungsmuster, nur mit vorhandener Ausstattung, ohne ausgeschlossene Übungen, Einschränkungen markiert
- Trainingsübersicht: Wochenfortschritt je Trainingstag, nächste Einheit mit Start, Übungen/Arbeitssätze/Muskelgruppen je Tag
- Zusammenfassung: trainierte Muskelgruppen, Vergleich mit der letzten vergleichbaren Einheit (Sätze, Volumen, geschätztes 1RM je Übung)
- Übungsverlauf mit Diagramm (geschätztes 1RM, schwerster Satz, Volumen bzw. Wiederholungen bei Körpergewicht)

## Neu in Iteration 2 „Ernährungstagebuch" (Branch, noch nicht live)
- Tagebuch je Tag mit Tagesnavigation, Frühstück/Mittag/Abend/Snacks und eigenen Mahlzeiten; Summe und Makros gegen das Tagesziel, fehlende Werte werden ausgewiesen statt als 0 gezählt
- Lebensmittelsuche: beim Tippen in der eigenen Datenbank (fehlertolerant, Marke + Produkt), Open Food Facts nur auf Knopfdruck (Nutzungsbedingungen: keine Suche beim Tippen, max. 10 Suchen/min); Treffer mit Barcode werden serverseitig zwischengespeichert (Quelle und Lizenz gespeichert)
- Menge in g/ml oder Portionen aus den Produktdaten, Live-Vorschau der Nährwerte; Einträge speichern einen Snapshot
- Bearbeiten (Menge, Mahlzeit), löschen, „Wie gestern" kopieren, zuletzt verwendete Einträge mit einem Tipp erneut eintragen, manuelle Einträge
- Offline-Erfassung mit kontogebundener Warteschlange; älterer Stand überschreibt nie einen neueren

## Bewusst noch nicht verfügbar (ehrlich gekennzeichnet)
- Plan-Import/-Teilen, eigene Übungen (restliche Phase 2); Ernährungstagebuch (Phase 3), KI-Coach (Phase 4), Integrationen (Phase 5), Bezahlung (Phase 6)
- Rechtstexte sind als ungeprüfte Entwürfe markiert

## Tests (letzter Lauf)
| Prüfung | Ergebnis |
|---|---|
| Typecheck (`tsc` strict) | ✅ |
| Lint | ✅ 0 Fehler, 0 Warnungen |
| Unit (Domänenlogik) | ✅ 169/169 |
| Integration (RLS, Datentrennung, Abo/Gutschein/Zähler, Workout-Sync) | ✅ 20/20 |
| E2E (Pixel 7, iPhone SE, Desktop) inkl. Training, Offline, Korrektur, Plan-Builder, Gerätewechsel mit Konflikt, Kontowechsel, Timer/Satztyp/RPE, Ernährungstagebuch (Open Food Facts über lokalen Ersatzdienst `e2e/off-mock.mjs`, `OFF_BASE_URL`) | ✅ 29/29 |
| Build | ✅ |

## Behobene Fehler in dieser Phase (Auswahl)
- Service Worker lud die Seite beim ersten Besuch neu und löschte dabei Formulareingaben
- Nach einem Validierungsfehler wurde die E-Mail-Adresse im Formular geleert (React-19-Formular-Reset)
- Onboarding-Buttons reagierten vor der Hydration nicht → jetzt bis zur Bereitschaft deaktiviert
- Nutzungszähler-Funktion war für angemeldete Nutzer aufrufbar → jetzt nur serverseitig

## Bekannte Grenzen
- Training auf zwei Geräten gleichzeitig: Konflikte werden erkannt, aber nicht satzweise zusammengeführt; der Nutzer wählt einen Stand. Schreiben beide Geräte in derselben Sekunde, kann ein Konflikt unbemerkt bleiben (Prüfung vor dem Speichern, nicht atomar in der Datenbank).
- Pausieren des ganzen Trainings, Tag überspringen/verschieben, Supersätze, Zeit-Übungen, Check-in und Standardpausen je Übung folgen mit Iteration 1b (brauchen Datenbankänderungen).
- Ernährung: Die Seite ist ohne Netz nur erreichbar, wenn sie geöffnet ist (kein Offline-Cache der Seite); Einträge selbst werden offline gesichert. Ohne `SUPABASE_SECRET_KEY` in Vercel werden Online-Treffer nicht zwischengespeichert (Suche funktioniert, eigene Datenbank wächst nicht). Die Open-Food-Facts-Grenze gilt pro Server-IP für alle Nutzer zusammen – für größere Nutzerzahlen ist ein eigener Datenabzug (Exportdatei) nötig. Die echte Open-Food-Facts-API konnte aus der Testumgebung nicht erreicht werden (Netzwerkregel); getestet ist gegen dokumentiertes Antwortformat.
- Signalton am Pausenende braucht eine vorherige Berührung (Browser-Regel) und ertönt nur, solange die App im Vordergrund ist.
- Wird ein Training offline beendet, erscheinen Rekorde und Empfehlungen erst nach der Übertragung.
- Ein Reload von /workout ohne Netz funktioniert, sobald die Seite einmal online aufgerufen wurde (Service-Worker-Cache).

## Offene Punkte / Blocker
Siehe `docs/DEPENDENCIES.md`: Supabase-Cloud-Projekt (Region EU), Zahlungsanbieter, Garmin-/Google-Zugang, rechtliche Prüfung, Markenprüfung „Spotter".
