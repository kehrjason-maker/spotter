# Spotter – verbindliche Arbeitsregeln

Diese Regeln gelten für jede Änderung an diesem Repository (Menschen und KI-Agenten).

## Grundsätze
- Qualität vor Quantität. Lieber eine Funktion vollständig und getestet als drei halbe.
- Keine erfundenen Daten, Studien, Nährwerte oder Statistiken. Fehlende Werte bleiben `null` und werden als „unbekannt" angezeigt, nie als 0.
- Keine vorgetäuschten Integrationen (Garmin, Google, Apple Health, Zahlungen). Was nicht angebunden ist, wird ehrlich als „nicht verfügbar" gekennzeichnet.
- Keine Buttons ohne Funktion. Keine Platzhalter, die wie fertige Funktionen aussehen.
- Generische Pläne werden nie als „personalisiert" bezeichnet. Jede Empfehlung hat eine nachvollziehbare Begründung.
- Statistiken stammen aus einer Quelle (zentrale Funktionen in `src/lib/domain`), damit sie sich nicht widersprechen.
- Keine unnötige Komplexität und keine unnötigen Änderungen an funktionierenden Komponenten.

## Daten & Sicherheit
- Keine API-Schlüssel im Frontend oder im Repository. Nur `NEXT_PUBLIC_*` ist öffentlich; `SUPABASE_SECRET_KEY` und KI-Schlüssel ausschließlich serverseitig (`src/lib/server-env.ts`).
- Jede neue Tabelle im `public`-Schema bekommt RLS. Der Integrationstest `tests/integration/rls.test.ts` schlägt sonst fehl.
- Abos, Gutscheine, Nutzungszähler und Integrations-Tokens werden nie direkt vom Client geschrieben.
- Keine destruktiven DB-Operationen (DROP, Massen-DELETE, `db reset` gegen entfernte Datenbanken) ohne Sicherung und ausdrückliche Freigabe.
- Schemaänderungen nur als neue Migration in `supabase/migrations/`, bestehende Migrationen nach dem ersten Deploy nie ändern.
- KI-Aktionen ändern nie direkt Daten: Vorschlag → Bestätigung durch Nutzer → Ausführung → rückgängig machbar.
- Gesundheitsdaten verlassen das System nur mit Einwilligung; Datenquellen mit `ai_sharing_allowed = false` gehen nie an KI-Anbieter.
- Keine Veröffentlichung in Produktion ohne Freigabe von Jason.

## Zielgruppe
- Nur Erwachsene ab 18 Jahren. Keine Kaloriendefizite unter 18, Defizit nie über 25 % des Bedarfs und nie unter den Grundumsatz.

## Tests (Pflicht vor jedem Merge)
```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm test:integration   # lokale Supabase nötig
pnpm test:e2e           # laufender Server, siehe README
```
- Zentrale Geschäftslogik (Trainings-, Progressions-, Ernährungs-Engine, Workout-Status) ist reines TypeScript in `src/lib/domain` und hat Unit-Tests. Neue Logik dort braucht Tests.
- Nach jeder Phase: Typecheck, Lint, Unit, Integration, E2E (mobil, kleines Handy, Desktop), Build, Sicherheits- und Mobile-Prüfung. Ergebnis in `STATUS.md`.

## Closed Beta
- Neue Funktionen nur, wenn sie die Beta-Abnahmekriterien in `BETA_READINESS.md` betreffen. Experimentelles hinter `src/config/features.ts` und sichtbar als „Experimentell“.
- Fehler nie mit Stacktrace in der Oberfläche; technische Details über `reportClientError` / `reportServerError` (bereinigt, `docs/MONITORING.md`). Keine Trainings-, Körper- oder Ernährungswerte in `app_errors` oder `product_events`.
- Testkonten über die Admin-API mit `app_metadata.beta_bypass = true` anlegen (zählen nicht als Tester, brauchen keinen Einladungscode).
- Release-Ablauf, Rollback und P0-Vorgehen: `RELEASE_CHECKLIST.md`. Bekannte Grenzen: `KNOWN_ISSUES.md`.

## Projektwissen
- Architektur: `docs/ARCHITECTURE.md` · Roadmap: `ROADMAP.md` · Stand: `STATUS.md`
- Fachliche Grundlagen und Quellen: `docs/knowledge/`
- Next.js 16: siehe `AGENTS.md` (Dokumentation in `node_modules/next/dist/docs/` lesen, APIs haben sich geändert).

## Verbindlicher Bildschutz

Freigegebene anatomische Übungsbilder einschließlich Vorschauen dürfen ohne ausdrückliche Zustimmung des Projektinhabers weder gelöscht noch überschrieben noch durch alte Bilder ersetzt werden. Zuordnungen und Prüfsummen erhalten. Neue Bildstände unter einer neuen Pfadversion ablegen.
