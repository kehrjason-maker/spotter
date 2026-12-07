# Roadmap

| Phase | Inhalt | Stand |
|---|---|---|
| 1 Fundament | Repo, Architektur, DB-Schema mit RLS, Auth, Onboarding, Plan-Generator, Kalorien-/Makroziel, Gewicht, Übungsbibliothek, Profil, PWA, Tests | ✅ |
| 2 Training | Workout-Tracking, Offline, Status, Progression, PRs, Plan-Builder, Plan-Import/-Teilen, eigene Übungen, Übungsbibliothek (891) | ✅ (offen: Stoppuhr für Zeitsätze, kg/lb) |
| 3 Ernährung | Tagebuch, Open Food Facts, Barcode, Portionen, Rezepte, Mahlzeiten, Grundnahrungsmittel | 🟡 offen: typische Portionen (Scoop, Scheibe) für Grunddaten, adaptive Kalorienanpassung mit Bestätigung, Wasser |
| 4 KI-Coach | Provider-Abstraktion, Kontext, bestätigbare und rückgängig machbare Aktionen, Limits | geplant (nicht gebaut, in der App als „in Vorbereitung“ gekennzeichnet) |
| 5 Fortschritt & Integrationen | Wochenbericht, Volumen ist/soll, Körpermaße; Health Connect, Garmin – nur mit echtem API-Zugang | geplant |
| 6 Premium & Polish | Zahlungsanbieter, Pro-Abo, Erinnerungen, Barrierefreiheit, rechtliche Prüfung | geplant (Premium-UX-Runden 1–3 erledigt) |

## Nächste Schritte (Gesamt-Überarbeitung, siehe `AUDIT.md`)
1. Trainings-Engine je Ziel prüfen (Kraft, Hypertrophie, Kraftausdauer, Fettabbau, Recomp, Powerbuilding), Deload-Hinweis
2. Ernährung: typische Portionen und Proteinprodukte, Tracking ohne Kalorienziel prüfen
3. Wochenbericht / Volumen ist vs. soll
4. Deutsche Anleitungen für die meistgenutzten Bibliotheksübungen (geprüft, nicht maschinell)
5. Typografie- und Kontrastprüfung, iOS-Gerätetest
