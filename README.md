# Spotter

Trainings-App für Krafttraining: schnelles Satz-Tracking, nachvollziehbare Progression, Trainingspläne (erstellen lassen, selbst bauen, importieren) und einfaches Ernährungstracking. Progressive Web App (PWA).

> Status: **Release-Kandidat für eine geschlossene Beta** (`0.9.0-beta.1`). Bewertung und Freigabeempfehlung: [BETA_READINESS.md](BETA_READINESS.md) · offene Punkte: [KNOWN_ISSUES.md](KNOWN_ISSUES.md) · Deployment/Rollback: [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) · Leitfaden für Tester: [BETA_TEST_GUIDE.md](BETA_TEST_GUIDE.md) · Stand: [STATUS.md](STATUS.md) · [ROADMAP.md](ROADMAP.md)

## Beta-Betrieb in Kürze
- Zugang nur mit Einladungscode (`beta_settings.invite_required`), Höchstzahl Tester konfigurierbar (`max_members`). Prüfung in der Datenbank (Trigger `handle_new_user`, Migration 0020).
- Verwaltung in der App unter `/admin` (nur Konten in `app_admins`): Einladungscodes, Kennzahlen, Feedback (CSV-Export), technische Fehler.
- Feedback: Profil → „Feedback geben“. Fehlerüberwachung und Kennzahlen ohne externe Dienste: [docs/MONITORING.md](docs/MONITORING.md).
- Feature Flags für experimentelle Funktionen: `src/config/features.ts`.

## Stack
Next.js 16 (App Router, React 19, TypeScript strict) · Tailwind CSS 4 · Supabase (Postgres, Auth, RLS) · Zod 4 · Vitest · Playwright · pnpm

## Lokale Entwicklung

Voraussetzungen: Node 22+, pnpm, Docker (für die lokale Supabase).

```bash
pnpm install
pnpm db:start                 # startet lokale Supabase, wendet Migrationen + Seed an
npx supabase status -o env    # Schlüssel für .env.local
cp .env.example .env.local    # Werte eintragen
pnpm dev                      # http://localhost:3000
```

Lokale E-Mails (Bestätigung, Passwort-Reset) landen in Mailpit: http://127.0.0.1:54324

## Skripte
| Befehl | Zweck |
|---|---|
| `pnpm typecheck` | Routen-Typen generieren + `tsc` |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit-Tests der Domänenlogik |
| `pnpm test:integration` | RLS-/Datentrennungs-Tests gegen lokale Supabase (`.env.local` laden) |
| `pnpm test:e2e` | Playwright (mobil, kleines Handy, Desktop) gegen `http://localhost:3000` |
| `pnpm check` | Typecheck, Lint, Unit-Tests, Build |
| `pnpm db:reset` | Lokale DB neu aufbauen (nur lokal!) |
| `pnpm db:seed:generate` | `supabase/seed.sql` aus dem Übungskatalog erzeugen |
| `pnpm icons` | App-Icons aus `brand/*.svg` erzeugen |

E2E lokal:
```bash
set -a; . ./.env.local; set +a
node e2e/off-mock.mjs & node e2e/import-mock.mjs &   # Ersatz für Open Food Facts, Alpha Progression, Hevy
pnpm build
OFF_BASE_URL=http://127.0.0.1:4599 AP_BASE_URL=http://127.0.0.1:4600 HEVY_API_BASE_URL=http://127.0.0.1:4600 pnpm start &
pnpm test:e2e     # optional PW_CHROME_PATH=/pfad/zu/chrome
```

## Struktur
```
src/app            Routen (App Router), Seiten sind Server Components
src/components     UI-Bausteine (ui/), Feature-Komponenten
src/lib/domain     Reine Geschäftslogik + Unit-Tests (Training, Ernährung, Progression …)
src/server         Server Actions, Abfragen, Auth, Entitlements
supabase           Migrationen, Seed, lokale Konfiguration
e2e, tests         Playwright- und Integrationstests
docs               Architektur, Design-System, Abhängigkeiten, Sicherheit, Wissensbasis
```

Regeln für Beiträge: [CLAUDE.md](CLAUDE.md).
