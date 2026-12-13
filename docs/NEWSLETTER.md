# Newsletter-Einwilligung

Stand: 08.12.2026 · Migration 0019 (`supabase/migrations/20261208000019_newsletter_consent.sql`)

## Was es gibt
- **Registrierung** (`/signup`): eigenes Kontrollkästchen unter den Nutzungsbedingungen. Freiwillig, nie vorausgewählt, Registrierung klappt ohne Häkchen.
- **Profil** (`/profile#newsletter`): an- und abmelden, Datum der Einwilligung sichtbar. Gilt auch für bestehende Konten.
- **Datenschutzhinweise** (`/legal/privacy`): Abschnitt „Newsletter“.
- Versand gibt es noch nicht. Spotter verschickt selbst keinen Newsletter.

## Speicherung (Nachweis)
- Tabelle `public.consents`, `consent_type = 'newsletter'`. Jede Änderung ist eine neue Zeile mit `granted`, `version` und `created_at` (Zeitpunkt). Die jüngste Zeile gilt.
- Bei der Registrierung gibt es noch keine Sitzung (E-Mail-Bestätigung). Das Häkchen geht deshalb als Nutzer-Metadaten (`newsletter_opt_in`, `newsletter_consent_version`) mit, der Trigger `handle_new_user` legt die Zeile an. Ohne Häkchen entsteht keine Zeile.
- Konto löschen löscht auch die Einwilligungen (`on delete cascade`). Der Datenexport enthält sie.

## Texte je Version
| Version | Text |
|---|---|
| `2026-12-newsletter-2` | Spotter-Newsletter per E-Mail mit Neuigkeiten, Angeboten und App-Updates. Freiwillig, jederzeit im Profil oder per Abmeldelink widerrufbar. |
| `2026-12-newsletter-1` | Ja, ich möchte den Spotter-Newsletter per E-Mail erhalten: Neuigkeiten, Angebote und Updates zur App. Freiwillig und jederzeit im Profil oder über den Abmeldelink im Newsletter widerrufbar. |

Text ändern: `NEWSLETTER_CONSENT_TEXT` und `NEWSLETTER_CONSENT_VERSION` in `src/lib/domain/consent/newsletter.ts` anpassen und hier eine neue Zeile ergänzen (alte bleibt stehen).

## Wer ist angemeldet?
Im Supabase-Dashboard → SQL Editor:

```sql
select * from public.newsletter_subscribers();
```

Liefert E-Mail, Zeitpunkt, Textversion und ob die Adresse bestätigt ist. Nur Konten, deren jüngste Newsletter-Zeile eine Zustimmung ist. Die Funktion ist für App-Nutzer gesperrt (nur `service_role` bzw. SQL-Editor).
An Adressen mit `email_confirmed = false` nichts schicken.

## Vor dem ersten Versand offen
- **Double-Opt-in**: In Deutschland üblich und für den Nachweis empfohlen: Bestätigungsmail speziell für den Newsletter, erst nach Klick versenden. Die Kontobestätigung prüft nur, dass die Adresse der Person gehört. Umsetzen mit dem Versanddienst (z. B. Brevo, Mailchimp, Resend Audiences), der DOI und Abmeldelink mitbringt.
- Abmeldelink in jeder Mail (im Text versprochen), Abmeldungen zurück in `consents` schreiben oder beim Versanddienst führen.
- Versanddienst als Auftragsverarbeiter in den Datenschutzhinweisen nennen, AV-Vertrag.
- Impressum im Newsletter. Rechtliche Prüfung steht ohnehin vor dem öffentlichen Start aus.
