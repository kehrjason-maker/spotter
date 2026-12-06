# Architektur

## Überblick
```
Browser (PWA, mobil zuerst)
  │  Server Components (Lesen) · Server Actions (Schreiben) · Service Worker (Offline-Shell)
  ▼
Next.js 16 auf Node (proxy.ts: Session-Refresh + Zugriffsschutz)
  │  src/server/*  → validiert mit Zod, nutzt Nutzer-Session (RLS) oder in Ausnahmefällen den Service-Key
  │  src/lib/domain/* → reine, getestete Geschäftslogik ohne I/O
  ▼
Supabase: Postgres (RLS auf allen public-Tabellen) · Auth (E-Mail + Passwort, Bestätigungspflicht)
```

## Schichten
| Schicht | Ort | Regeln |
|---|---|---|
| Domäne | `src/lib/domain` | Reines TypeScript, deterministisch, versioniert (`*_ENGINE_VERSION`), vollständig unit-getestet. Kein Zugriff auf DB, Netz, Datum (Datum wird übergeben). |
| Server | `src/server` | Server Actions + Abfragen. Eingaben mit Zod prüfen, `requireUser()` zuerst. Schreiben grundsätzlich mit Nutzer-Session, damit RLS greift. Service-Key nur für Kontolöschung, Abo-/Zählerlogik. |
| UI | `src/app`, `src/components` | Seiten sind Server Components; Laufzeitdaten (Cookies, searchParams) nur innerhalb von `<Suspense>` (Cache Components). Client Components nur für Interaktion. |
| Datenbank | `supabase/migrations` | Alle Tabellen mit RLS. Mehrschritt-Schreibvorgänge als Postgres-Funktion (atomar), z. B. `create_training_plan`. |

## Zentrale Entscheidungen
- **Engines als Bibliothek statt KI**: Trainingsplan, Kalorienziel, Progression und Workout-Status werden regelbasiert berechnet. Der spätere KI-Coach erklärt und schlägt vor, rechnet aber nicht selbst und ändert nie direkt Daten.
- **Unveränderliche Planversionen**: Jede Planänderung erzeugt eine neue `training_plan_versions`-Zeile; alte Workouts verweisen weiter auf ihre Version. Eingaben, Engine-Version und Begründung werden mitgespeichert.
- **Client-UUIDs** für Workouts, Sätze und Ernährungseinträge: Offline erfasste Daten können später idempotent synchronisiert werden (Phase 2).
- **Fehlende Werte sind `null`**, nie 0. Summen über Nährwerte kennzeichnen Unvollständigkeit.
- **Entitlements serverseitig** (`src/config/entitlements.ts` + `src/server/entitlements.ts`), Beta-Freischaltung per `BETA_UNLOCK_ALL`. Pro-Status kommt ausschließlich aus `subscriptions`, die der Client nicht schreiben kann.
- **Gesundheitsintegrationen**: Tokens in `health_connection_secrets` (nur Service-Rolle, verschlüsselt abzulegen), Rohdaten in `health_records` mit Quelle. `data_sources.ai_sharing_allowed` steuert, ob Daten je an einen KI-Anbieter gehen (Garmin/Google standardmäßig nein).
- **KI-Provider-Abstraktion** (Phase 4): Ein Interface, Schlüssel nur serverseitig, Kontext-Engine baut Minimal-Kontext, Rate-Limit über `consume_usage` (nur Service-Rolle).

## Datenmodell (Kurzfassung)
Siehe `supabase/migrations/20261206000001_init.sql`. Gruppen:
- Profil & Ziele: `profiles`, `user_goals`, `training_preferences`, `nutrition_preferences`, `consents` (Historie, Widerruf = neuer Eintrag)
- Training: `exercises`, `exercise_muscles`, `muscle_groups`, `training_plans`, `training_plan_versions`, `training_days`, `planned_exercises`, `workout_sessions`, `workout_exercises`, `workout_sets`, `personal_records`, `progression_recommendations`
- Ernährung: `foods`, `food_nutrients`, `food_portions`, `recipes`, `recipe_ingredients`, `meals`, `meal_items`, `food_logs`, `water_logs`, `nutrition_targets`
- Körper & Fortschritt: `weight_logs`, `body_measurements`, `progress_photos`, `weekly_reports`
- Integrationen: `data_sources`, `health_connections`, `health_connection_secrets`, `health_records`
- Coach: `coach_conversations`, `coach_messages`, `coach_recommendations`, `pending_coach_actions`
- Monetarisierung: `subscriptions`, `promo_codes`, `promo_redemptions`, `usage_counters`
- Metriken: `product_events` (nur Ereignisnamen, keine Gesundheitswerte)

## Offline/PWA
`public/sw.js`: Navigationen network-first mit Offline-Seite, statische Assets cache-first, Supabase/Auth/API werden nie gecacht. Updates werden angeboten statt erzwungen. `/workout` enthält keine Nutzerdaten und wird zusätzlich gecacht.

## Workout-Tracking (Phase 2)
```
Plan-/Heute-Seite ──(Vorlage: Vorgaben, letzte Leistung, offene Empfehlung)──▶ Client
Client: src/lib/domain/workout/session.ts (reine Aktionen) + src/lib/workout/store.ts (localStorage, Warteschlange)
   │  jede Änderung lokal; Übertragung verzögert (1,5 s), bei „online", alle 30 s
   ▼
Server Action syncWorkout ─ Zod ─▶ RPC sync_workout (security invoker, eine Transaktion)
   - vollständiger Stand je Workout, Client-UUIDs → idempotent
   - client_updated_at: älterer Stand wird verworfen ('stale')
   - fehlende Übungen/Sätze → deleted_at; ausgewertete Sessions gesperrt ('finalized')
   ▼ (wenn beendet)
finalizeSession: evaluateWorkout (Status, Rekorde, Empfehlungen) → finalized_at wird atomar beansprucht
```
- Status wird ausschließlich über `deriveWorkoutStatus` berechnet – lokal (Anzeige offline) wie serverseitig (gespeichert).
- Geplante Sätze kommen aus dem Plan des Tages, nicht aus dem Workout: entfernte Übungen senken den Erfüllungsgrad.
- Abmelden/Kontolöschung leert den lokalen Speicher; bei nicht übertragenen Daten wird vorher gewarnt.
