# Spotter

Intelligenter persönlicher Fitness-Coach: Training, Ernährung, Progression und (später) KI-Coach in einer App. Zuerst als PWA, später nativ.

> Status: Phase 1 (Fundament) – siehe [STATUS.md](STATUS.md) und [ROADMAP.md](ROADMAP.md).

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
