# Beta-Feedback

Sammelstelle für Rückmeldungen aus dem 14-Tage-Praxistest. Rückmeldungen kommen über **Profil → Feedback** in der App (Tabelle `beta_feedback`, nur für die eigene Person lesbar; Auswertung über das Supabase-Dashboard) oder direkt an Jason.

## Ablauf des Praxistests
1. Tag 1: Onboarding, Plan erzeugen oder importieren, erstes Training. Startgewichte selbst wählen (Spotter schlägt ohne Verlauf keine vor).
2. Tag 2–14: jedes Training mit Spotter erfassen, auch verkürzte, spontane und abgebrochene Einheiten.
3. Mindestens einmal bewusst testen: Funkloch im Studio (Flugmodus), Gerät besetzt (Übung tauschen), Übung umsortieren, Top-/Back-off-Satz, Training auf einem zweiten Gerät fortsetzen, Einheit aus dem Verlauf wiederholen.
4. Ernährung optional, aber wenn, dann an mindestens 7 Tagen vollständig.
5. Nach Tag 7 und Tag 14: Fortschrittsseite (Kraftentwicklung, Wochenrückblick, Ziele) ansehen und notieren, ob die Zahlen plausibel sind.

## Kategorien (wie in der App)
| Kategorie | Bedeutung |
|---|---|
| Fehler | Etwas funktioniert nicht oder zeigt falsche Werte |
| Nervt | Funktioniert, kostet aber zu viele Taps oder Zeit |
| Übung fehlt | Übung oder Gerät nicht in der Bibliothek |
| Langsam | Spürbare Wartezeit |
| Unklar | Text, Zahl oder Empfehlung nicht verständlich |
| Idee | Wunsch für später |

## Priorisierung
- **P0** Datenverlust, falsche Gewichte/Rekorde/Empfehlungen, Sicherheitsproblem → sofort.
- **P1** blockiert das Training im Studio (Satz nicht erfassbar, Timer falsch, Sync hängt) → innerhalb eines Tages.
- **P2** nervt oder unklar, Workaround vorhanden → nächste Runde.
- **P3** Ideen, fehlende Übungen ohne gute Alternative → sammeln.

## Eingegangenes Feedback

| Datum | Kategorie | Priorität | Beschreibung | Status |
|---|---|---|---|---|
| – | – | – | Noch kein Feedback eingegangen (Funktion seit 2026-12-07 live). | – |

## Synthetischer Vorlauf (2026-12-07)
Vor dem echten Praxistest wurde ein 14-Tage-Verlauf automatisiert durchgespielt (`src/lib/domain/__tests__/simulation-two-weeks.test.ts`): Planeinheiten, Brustpresse besetzt (Übung getauscht), schlechter Tag, verkürztes Training, einzelner Satz, spontane Einheit. Ergebnis: Status (vollständig, teilweise, spontan) korrekt, Bankdrücken 40 → 40 (nach schlechtem Tag gehalten, nicht gesenkt) → 42,5 kg, ein einzelner Satz zählt nicht als vollständiges Training. Dieser Test ersetzt keinen echten Studiobesuch.
