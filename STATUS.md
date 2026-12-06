# Status

Stand: 06.12.2026 · Phase 1 (Fundament) und Phase 2 (Workout-Tracking, Kern) abgeschlossen, lokal getestet, **nicht deployed**.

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

## Bewusst noch nicht verfügbar (ehrlich gekennzeichnet)
- Plan-Import/-Teilen, eigene Übungen (restliche Phase 2); Ernährungstagebuch (Phase 3), KI-Coach (Phase 4), Integrationen (Phase 5), Bezahlung (Phase 6)
- Rechtstexte sind als ungeprüfte Entwürfe markiert

## Tests (letzter Lauf)
| Prüfung | Ergebnis |
|---|---|
| Typecheck (`tsc` strict) | ✅ |
| Lint | ✅ 0 Fehler, 0 Warnungen |
| Unit (Domänenlogik) | ✅ 138/138 |
| Integration (RLS, Datentrennung, Abo/Gutschein/Zähler, Workout-Sync) | ✅ 20/20 |
| E2E (Pixel 7, iPhone SE, Desktop) inkl. Training, Offline-Erfassung, Korrektur, Plan-Builder | ✅ 19/19, zweimal stabil |
| Build | ✅ |

## Behobene Fehler in dieser Phase (Auswahl)
- Service Worker lud die Seite beim ersten Besuch neu und löschte dabei Formulareingaben
- Nach einem Validierungsfehler wurde die E-Mail-Adresse im Formular geleert (React-19-Formular-Reset)
- Onboarding-Buttons reagierten vor der Hydration nicht → jetzt bis zur Bereitschaft deaktiviert
- Nutzungszähler-Funktion war für angemeldete Nutzer aufrufbar → jetzt nur serverseitig

## Bekannte Grenzen
- Training auf zwei Geräten gleichzeitig: Der neuere Stand gewinnt (keine Zusammenführung einzelner Sätze).
- Wird ein Training offline beendet, erscheinen Rekorde und Empfehlungen erst nach der Übertragung.
- Ein Reload von /workout ohne Netz funktioniert, sobald die Seite einmal online aufgerufen wurde (Service-Worker-Cache).

## Offene Punkte / Blocker
Siehe `docs/DEPENDENCIES.md`: Supabase-Cloud-Projekt (Region EU), Zahlungsanbieter, Garmin-/Google-Zugang, rechtliche Prüfung, Markenprüfung „Spotter".
