# Roadmap

| Phase | Inhalt | Stand |
|---|---|---|
| 1 Fundament | Repo, Architektur, DB-Schema mit RLS, Auth, Onboarding, Plan-Generator, Kalorien-/Makroziel, Gewicht, Übungsbibliothek, Profil, PWA, Tests | ✅ |
| 2 Training | Workout-Tracking, Offline, Status, Progression, PRs, Plan-Builder, Plan-Import/-Teilen, eigene Übungen, Übungsbibliothek (907), Top-/Back-off-Sätze, Verlaufsbewertung, Ziele, Tag duplizieren | ✅ (offen: Stoppuhr für Zeitsätze, kg/lb, Distanzübungen, Drag-and-drop, Mehrfachauswahl) |
| 3 Ernährung | Tagebuch, Open Food Facts, Barcode, eigene Portionen, Rezepte, Mahlzeiten, Grundnahrungsmittel, adaptives Kalorienziel mit Bestätigung, Essen fotografieren (KI-Erkennung, `docs/MEAL_SCAN.md`) | 🟡 offen: Wasser; Foto-Erfassung braucht API-Schlüssel und Genauigkeitstest mit gewogenen Mahlzeiten |
| 4 KI-Coach | Provider-Abstraktion, Kontext, bestätigbare und rückgängig machbare Aktionen, Limits | geplant (nicht gebaut, in der App als „in Vorbereitung“ gekennzeichnet) |
| 5 Fortschritt & Integrationen | Wochenrückblick mit Volumen ist/soll (✅), Körpermaße; Health Connect, Garmin – nur mit echtem API-Zugang | 🟡 |
| 6 Premium & Polish | Zahlungsanbieter, Pro-Abo, Erinnerungen, Barrierefreiheit, rechtliche Prüfung | geplant (Premium-UX-Runden 1–3 erledigt) |

## Closed Beta (ab 2026-12-08, siehe `BETA_READINESS.md`)
1. ✅ Release-Kandidat 0.9.0-beta.1: Einladungscodes, Feedback 2.0, Fehlerprotokoll, Kennzahlen, Verwaltung, erster Start ohne leeres „Heute“
2. Offen (Jason): Rechtstexte/Impressum, AVV, SMTP, Backups, Gerätetest iPhone/Android (`RELEASE_CHECKLIST.md` A1–A10)
3. Beta-Start mit 5–8 Testern, nach einer Woche Auswertung in `/admin`, dann auf bis zu 20 erweitern
4. Danach nach Feedback: Übungsbilder, Scheibenrechner, Mesozyklus mit geplanter Entlastungswoche, Benachrichtigung bei Fehlerspitzen

## Nächste Schritte (Gesamt-Überarbeitung, siehe `AUDIT.md`)
1. ✅ Trainings-Engine je Ziel prüfen (Kraft, Hypertrophie, Kraftausdauer, Fettabbau, Recomp, Powerbuilding), Deload-Hinweis
2. ✅ Ernährung: eigene Portionen, adaptives Kalorienziel (Tracking ohne Kalorienziel im Code geprüft)
3. ✅ Wochenrückblick / Volumen ist vs. soll
4. Deutsche Anleitungen für die meistgenutzten Bibliotheksübungen (geprüft, nicht maschinell)
5. ✅ Kontrastprüfung (iOS-Gerätetest offen)

## Training First (2026-12-07, siehe `AUDIT.md` „Training First“)
Reihenfolge nach Jasons Vorgabe: Trainingsmodus, Planerstellung, Progression, Übungsdatenbank, Fortschritt, dann Ernährung. KI-Coach ruht.
1. ✅ Satzerfassung (Vorher-Spalte mobil, Gewicht übernehmen, Aufwärmrampe, Top-/Back-off, Tippfehlerschutz)
2. ✅ Progression mit RIR, Verlaufsbewertung, eigene Gewichtsstufe
3. ✅ Generator: freie Zeit, Prioritätsvergleich; Builder: Tag duplizieren
4. ✅ Fortschritt: Kraftentwicklung, Ziele, direkt/indirekt
5. ✅ Beta-Feedback, 14-Tage-Simulation
6. Offen: Distanz- und einseitige Erfassung, Drag-and-drop im Builder, Plan archivieren/duplizieren, mehrere Übungen auf einmal hinzufügen, Stoppuhr für Zeitsätze, echter 14-Tage-Praxistest

## Fokus auf vier Kernbereiche (ab 2026-12-07, siehe `docs/FOCUS_AUDIT.md`)
Nur noch Trainingstracking, Planerstellung, Progression und Bedienung. KI-Coach, KI-Essensanalyse, Ernährung, Integrationen und Gamification werden nicht weiterentwickelt (bestehende Funktionen bleiben, Ausblenden über `src/config/features.ts`).
1. ✅ Runde 1: Generator 1.3.0, Progression 1.2.0, Trainingsseite/Zusammenfassung/Trainingsmodus, Feature Flags
2. Übungsbilder, Mesozyklus mit Entlastungswoche, Scheibenrechner, kürzeres Onboarding, iPhone-Test
