# Roadmap

| Phase | Inhalt | Stand |
|---|---|---|
| 1 Fundament | Repo, Architektur, DB-Schema mit RLS, Auth, Onboarding, Trainingsplan-Generator mit Muskelprioritäten, Kalorien-/Makroziel mit Begründung, Gewichtsverlauf, Übungsbibliothek, Profil (Theme, Export, Löschung, Gutschein), PWA-Grundlage, Tests | ✅ abgeschlossen (siehe STATUS.md) |
| 2 Training | Workout-Tracking (schnelle Satz-Erfassung, Pausentimer, offline mit Synchronisation), Status-Logik in der UI, Progressionsempfehlungen, PRs, manueller Plan-Builder, Plan-Import/-Teilen, eigene Übungen | 🟡 Kern fertig (Tracking, Offline, Auswertung, Verlauf); offen: Plan-Builder, Import/Teilen, eigene Übungen, Bearbeiten alter Trainings |
| 3 Ernährung | Tagebuch, Lebensmittel-DB (Open Food Facts), Barcode-Scan, Portionen, Rezepte, Wasser, adaptive Kalorienanpassung mit Bestätigung, Mahlzeitenpläne | geplant |
| 4 KI-Coach | Provider-Abstraktion, Kontext-Engine, bestätigbare und rückgängig machbare Aktionen, Rate-Limits (Standard 5/Tag), Beta-Freischaltung | geplant |
| 5 Fortschritt & Integrationen | Statistiken, Wochenbericht, Körpermaße, Fotos; Health Connect / Google Health, Garmin, Apple Health (nativ) – nur mit echtem API-Zugang | geplant |
| 6 Premium & Polish | Zahlungsanbieter, Pro-Abo, Retention (Erinnerungen, Streaks mit Augenmaß), Performance, Barrierefreiheit, rechtliche Endprüfung, native App | geplant |

## Nächste Schritte (Rest Phase 2, priorisiert)
1. Ausgewertete Trainings nachträglich korrigieren (mit Neuberechnung von Status/Rekorden)
2. Manueller Plan-Builder (Tage, Übungen, Sätze, Wdh.-Bereiche) mit Validierung durch die Engine
3. Eigene Übungen
4. Plan exportieren/importieren und per Link teilen
5. e1RM-Kurve je Übung, Wochenvolumen tatsächlich vs. geplant
