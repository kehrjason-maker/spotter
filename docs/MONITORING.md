# Fehlerüberwachung, Beta-Kennzahlen und Feedback

Stand: 2026-12-08 (Migration 0020). Ziel: Probleme der Tester finden, ohne einzelne Personen zu überwachen und ohne Trainings-, Körper- oder Ernährungsdaten an Analyse-Dienste zu geben. Es gibt **keinen externen Monitoring-Dienst** (kein Sentry, keine Tracking-Pixel); alles liegt in der eigenen Supabase-Datenbank (Frankfurt) und in den Vercel-Logs.

## Was erfasst wird

| Quelle | Tabelle | Inhalt | Nicht enthalten |
|---|---|---|---|
| Browser: unbehandelte Fehler, Render-Fehler (`error.tsx`), Workout-/Tagebuch-Sync-Fehler, Konflikte, Sync > 5 s, Screenshot-Upload | `app_errors` (`source = client`) | Fehlerart, bereinigte Meldung (≤ 300 Zeichen), Seite ohne IDs/Query, App-Version, grober Gerätetyp („iOS Safari“), zufällige Geräte-ID | Konto-ID, E-Mail, Tokens, Schlüssel, Gewichte, Sätze, Lebensmittel |
| Server: `sync_workout` fehlgeschlagen, Auswertung nach Abschluss fehlgeschlagen, Tagebuch-Speicherung, Registrierung, Feedback | `app_errors` (`source = server`) + Vercel-Log `[spotter] …` | Bereich, Fehlercode, bereinigte Meldung | wie oben |
| Nutzung | `product_events` | `app_open` (höchstens 1× pro Tag), `onboarding_completed`, `first_plan_created`, `feedback_sent` | Inhalte |
| Feedback | `beta_feedback` + Storage-Bucket `feedback` | Kategorie, Text, optional Bereich, Screenshot (verkleinert, als JPEG neu kodiert → ohne EXIF), technische Angaben **nur nach Häkchen** | Passwörter, Gesundheitsdaten (Hinweis im Formular) |

Bereinigung: `src/lib/telemetry/sanitize.ts` (E-Mails → `[email]`, JWTs → `[token]`, `sb_…`/`sk-…`/`AIza…` → `[key]`, Query-Strings entfernt, UUIDs → `:id`, Zahlen ab 5 Stellen → `#`). Unit-Tests: `src/lib/telemetry/__tests__/sanitize.test.ts`.

Drosselung: im Browser gleiche Meldung höchstens alle 5 min, max. 30 pro Sitzung; serverseitig max. 60 pro Geräte-ID und Stunde (`/api/telemetry`). Endpoint antwortet immer 204 und speichert nur mit `SUPABASE_SECRET_KEY` (in Vercel gesetzt).

Aufbewahrung: `select public.prune_app_errors();` löscht Einträge älter als 90 Tage (manuell im SQL-Editor; kein Cron eingerichtet).

## Auswertung

- **In der App:** Profil → „Beta-Verwaltung“ (`/admin`, nur Konten in `app_admins`). Zeigt Zugang/Einladungen, Funnel (Registriert → E-Mail bestätigt → Onboarding → Plan → erstes Training gestartet/gespeichert → Ernährung → Feedback), D1/D7/D14-Retention, aktive Tester (7 Tage), Workouts vollständig/teilweise/abgebrochen, Feedback mit Status und Screenshot, Fehler der letzten 7 Tage.
- **Feedback als CSV:** `/api/admin/feedback` (Button „CSV exportieren“). Semikolon-getrennt, UTF-8 mit BOM, Formel-Injektion abgefangen. Enthält statt E-Mail nur eine pseudonyme Kurzkennung (`md5(user_id)` 8 Zeichen).
- **SQL-Editor:** `select public.admin_beta_metrics();` funktioniert nur als Admin-Nutzer; im Dashboard (Rolle `postgres`) direkt die Tabellen abfragen, z. B. `select kind, count(*) from app_errors where created_at > now() - interval '1 day' group by 1;`.
- Kennzahlen zählen nur Beta-Konten ohne `source = 'admin'` (Test-/Supportkonten).

Definitionen: Aktiver Tag = App geöffnet, Training gestartet oder Essen erfasst (Europe/Berlin). Retention Dn = Anteil der Tester, die genau am Tag n nach der Registrierung aktiv waren, unter allen, deren Tag n schon erreicht ist.

## Was bewusst fehlt / offen

- Keine Real-User-Messung von LCP/INP (keine Web-Vitals-Telemetrie). Vercel Speed Insights wäre möglich, braucht aber eine Datenschutzprüfung.
- Kein Alarm per E-Mail/Push bei Fehlerspitzen: Jason schaut in `/admin` bzw. Vercel → Observability.
- Langsame Serverfunktionen: nur indirekt (Sync > 5 s aus dem Browser). Für Details Vercel-Logs/Observability.
- Rechtsgrundlage für Fehlerprotokoll und Nutzungsereignisse ist von einer fachkundigen Person zu prüfen (Datenschutzhinweise beschreiben die Verarbeitung).
