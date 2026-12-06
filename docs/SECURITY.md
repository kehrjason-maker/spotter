# Sicherheit

## Umgesetzt
- **Row Level Security** auf allen Tabellen im `public`-Schema; automatisch geprüft in `tests/integration/rls.test.ts` (inkl. Datentrennung zwischen zwei echten Nutzern).
- **Serverseitig verwaltete Daten**: `subscriptions`, `promo_codes`, `usage_counters`, `health_connection_secrets` sind für Clients nicht beschreibbar. Gutscheine nur über `redeem_promo_code` (atomar, einmal pro Nutzer). Zähler nur über `consume_usage` mit Service-Rolle.
- **Schlüssel**: nur Publishable Key im Browser; `SUPABASE_SECRET_KEY` ausschließlich in `server-only`-Modulen. `.env*` außer `.env.example` ist gitignored.
- **Auth**: Supabase Auth, E-Mail-Bestätigung Pflicht, `getClaims()` (JWT-Prüfung) statt ungeprüfter Session, Session-Refresh im Proxy, keine Konto-Enumeration bei Registrierung/Reset.
- **Eingaben**: Zod-Validierung in allen Server Actions; Datenbank-Constraints als zweite Linie.
- **HTTP-Header**: CSP (`default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS.
- **Service Worker** cacht nie Supabase-, Auth- oder API-Antworten.
- **Kontolöschung** löscht den Auth-Nutzer; alle Nutzerdaten hängen per `on delete cascade` daran.

## Bekannte Restpunkte
- CSP erlaubt `'unsafe-inline'` für Skripte (Theme-Skript, Next-Inline-Skripte). Ziel: Nonce-basierte CSP vor dem öffentlichen Start.
- Rate-Limiting für Login/Registrierung: Supabase-Standardlimits; für Produktion prüfen und ggf. Captcha ergänzen.
- Integrations-Tokens sollen verschlüsselt abgelegt werden (Schlüsselverwaltung festlegen, Phase 5).
- Penetrationstest vor dem öffentlichen Start.

## Meldung von Sicherheitslücken
Bis zum Start direkt an den Projektverantwortlichen.
