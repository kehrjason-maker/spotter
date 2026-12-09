# Release-Checkliste Closed Beta

Stand: 2026-12-08 · Release-Kandidat `0.9.0-beta.1` · Hosting: Vercel (Projekt „spotter“, Auto-Deploy von `main`) + Supabase Cloud (Projekt `jcwifougomsosvuatese`, Frankfurt).

Legende: ✅ erledigt und geprüft · ⏳ offen, technisch (Claude/Jason) · 🔒 offen, nur Jason (Zugang, Vertrag, Rechtliches) · ⚖️ externe Prüfung nötig

## A. Freigabevoraussetzungen vor dem ersten echten Tester

| # | Punkt | Status | Wer |
|---|---|---|---|
| A1 | Verantwortliche Stelle (Name, Anschrift, Kontakt) in Datenschutzhinweisen ergänzen, Impressum anlegen. Keine Angaben erfinden. | 🔒⚖️ offen | Jason |
| A2 | Datenschutzhinweise und Beta-Testbedingungen fachlich prüfen lassen (Gesundheitsdaten Art. 9 DSGVO, Fehlerprotokoll, Nutzungsereignisse, Feedback-Screenshots, KI-Anbieter USA) | ⚖️ offen | Jason |
| A3 | Auftragsverarbeitungsverträge (AVV/DPA) mit Supabase und Vercel abschließen; Drittlandübermittlung (Vercel Inc., Google Gemini) prüfen | 🔒⚖️ offen | Jason |
| A4 | Eigener SMTP-Versand in Supabase Auth (Standard-SMTP ist nur für Tests, stark begrenzt). Ohne ihn kommen Bestätigungs- und Passwort-Mails bei mehreren Testern nicht zuverlässig an. | 🔒 offen | Jason (Anbieter + Zugang) |
| A5 | Backups: Supabase Free hat **keine** automatischen Backups (Doku: nur Pro/Team/Enterprise). Entweder Pro-Plan (tägliche Backups, 7 Tage) oder vor Start und wöchentlich `supabase db dump` mit Datenbank-Passwort. | 🔒 offen | Jason (Kosten/Zugang) |
| A6 | Supabase Auth: „Leaked password protection“ einschalten (Advisor-Warnung; je nach Plan verfügbar) | 🔒 offen | Jason (Dashboard) |
| A7 | Migration 0020 in der Cloud-DB, danach Beta-Zugang geschlossen (`invite_required = true`, `max_members = 20`) | siehe Abschnitt C | Claude |
| A8 | Jason als Admin eintragen (`app_admins`), Einladungscodes über `/admin` erzeugen | siehe Abschnitt C | Claude / Jason |
| A9 | Namens- und Markenprüfung „Spotter“ vor öffentlicher Veröffentlichung (für die geschlossene Beta nicht blockierend) | ⚖️ offen | Jason |
| A10 | Test auf echtem iPhone (Safari + Homescreen-App) und echtem Android-Gerät; bisher nur Emulation | ⏳ offen | Jason (Gerät) |

## B. Technische Prüfung je Release

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm test:integration                      # lokale Supabase (pnpm db:start)
pnpm test:e2e                              # gegen pnpm start; KI-Specs separat mit MEAL_SCAN_PROVIDER=mock
pnpm audit --prod                          # keine bekannten Schwachstellen
```
Supabase Advisors (Security) prüfen: Dashboard → Advisors oder MCP `get_advisors`.

## C. Deployment (Reihenfolge einhalten)

Die Cloud-DB hat keine Migrations-Historie; Migrationen werden per SQL eingespielt (Supabase MCP `execute_sql` oder SQL-Editor). Alle Migrationen sind additiv, alter Code läuft mit neuem Schema.

1. Lesende Prüfabfrage: `select to_regclass('public.beta_settings');` → `null` = 0020 fehlt noch.
2. Migration `supabase/migrations/20261208000020_beta_access.sql` vollständig in einer Transaktion ausführen.
3. Prüfen: `select * from beta_settings; select source, count(*) from beta_members group by 1;` (bestehende Konten = `existing`).
4. PR nach `main` mergen → Vercel baut automatisch. Status im Vercel-Dashboard bzw. MCP `list_deployments` auf READY prüfen.
5. Beta schließen: `update public.beta_settings set invite_required = true, max_members = 20 where id;` (jederzeit umkehrbar, auch über `/admin`).
6. Admin eintragen: `insert into public.app_admins (user_id) select id from auth.users where email = '<Jasons Adresse>';`
7. Rauchtest live: `/welcome`, `/signup` zeigt Feld „Einladungscode“, Anmeldung, „Heute“, Training starten/abbrechen, `/profile/feedback` senden, `/admin` öffnen.
8. Einladungscodes in `/admin` erzeugen und **erst nach Jasons Freigabe** verschicken.

Einladungslink: `https://spotter-ashy.vercel.app/signup?code=BETA-XXXX-XXXX-XXXX` (Code wird vorausgefüllt).

## D. Rollback

- **App:** Vercel → Deployments → letztes funktionierendes Production-Deployment → „Instant Rollback“ (bzw. MCP `request_rollback`). Danach `main` per Revert-PR angleichen, sonst deployt der nächste Merge den Fehler erneut.
- **Datenbank:** Migrationen sind additiv; ein App-Rollback braucht keinen DB-Rollback (alter Code ignoriert neue Tabellen/Spalten). Ausnahme Registrierung: der neue Trigger `handle_new_user` prüft Einladungscodes. Notfalls öffnen mit `update beta_settings set invite_required = false where id;`.
- **Kein** `db reset`, kein `drop` auf der Cloud-DB. Datenrettung nur aus Backups (siehe A5).
- Testerdaten liegen zusätzlich lokal auf den Geräten (laufende Trainings, ungesendete Tagebucheinträge) und werden nach einem Rollback automatisch erneut übertragen (idempotent).

## E. Vorgehen bei kritischen Fehlern (P0)

1. Erkennen: Feedback „Fehler melden“ oder `/admin` → „Technische Fehler“, Vercel Observability.
2. Einschätzen (≤ 1 h): Datenverlust, fremde Daten sichtbar, Anmeldung/Training starten/speichern unmöglich = P0.
3. Eindämmen: Vercel Instant Rollback; bei Sicherheitsproblem zusätzlich Registrierung schließen (`max_members` auf aktuelle Zahl) und betroffene Funktion per Feature Flag (`src/config/features.ts`) ausblenden.
4. Beheben auf Branch mit Regressionstest, volle Testrunde (B), Merge.
5. Tester informieren (Jason), Eintrag in `KNOWN_ISSUES.md` und `CHANGELOG.md`.
6. Bei Datenschutzvorfall: Meldepflichten nach Art. 33/34 DSGVO prüfen lassen (72 h).

## F. Umgebungen

| Umgebung | Datenbank | Zweck |
|---|---|---|
| Lokal / CI-ähnlich | `pnpm db:start` (Docker) | Alle automatisierten Tests |
| Vercel Preview (je Branch) | **dieselbe** Cloud-DB wie Produktion (Env-Variablen für Preview gesetzt) | Nur Sichtprüfung, keine Testdaten-Massen. Eine getrennte Staging-DB wäre ein zweites Supabase-Projekt (Free-Limit: 2 aktive Projekte, belegt durch „spotter“ und ein anderes Projekt) |
| Production | Cloud-DB Frankfurt | Beta |

## G. Environment-Variablen (Vercel, Stand 2026-12-08)

Gesetzt: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (nur Server), `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `BETA_UNLOCK_ALL`, `COACH_DAILY_LIMIT`. Nicht gesetzt: `NEXT_PUBLIC_SITE_URL` (App nimmt den Host der Anfrage; für E-Mail-Links mit eigener Domain setzen). Keine Schlüssel im Repository; `.env.local` ist in `.gitignore`.
