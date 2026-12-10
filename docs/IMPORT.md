# Trainingspläne importieren und teilen

Stand: 06.12.2026 · Migration `20261206000009_plan_import_share.sql`

Einstieg: **Training → „Dein Plan“ → „Plan importieren“** (`/training/import`), außerdem oben in **„Meine Pläne“** und bei fehlendem Plan auf „Heute“ und „Training“ (seit 10.12.2026 nicht mehr im ⋯-Menü versteckt). Jeder Import läuft über eine Vorschau. Gespeichert wird erst mit **„Speichern und aktivieren“** (danach direkt `/training` mit Bestätigung und Startknopf) oder **„Nur speichern“** (nur bei vorhandenem aktivem Plan; danach die Planseite mit „Diesen Plan aktivieren“). Höchstens ein Plan ist aktiv (eindeutiger Index `training_plans_one_active`). Ein neues Konto, das vor dem Onboarding importiert, behält den importierten Plan: das erste Onboarding erzeugt dann keinen Plan. Ursachen und Tests aus dem Betatest: `docs/IMPORT_BETATEST.md`.

## Unterstützte Quellen

| Quelle | Weg | Status | Begründung |
|---|---|---|---|
| Alpha Progression | Freigabelink `https://alphaprogression.com/<Code>` (auch `/de/<Code>`, ohne `https://`) | ✅ unterstützt | Öffentliche, serverseitig gerenderte Seite, `robots.txt` erlaubt Abruf. Geprüft mit echtem Link (`/4R4fpu`) im Browser |
| Alpha Progression | Text kopieren (Plan in der App öffnen → Text) | ✅ | Textparser erkennt die AP-Darstellung |
| Hevy | Offizielle Hevy-API mit eigenem API-Schlüssel (Hevy Pro, hevy.com/settings?developer) | ✅ | Dokumentierte API (`/v1/routines`, `/v1/routine_folders`). Schlüssel wird nur für die Anfrage genutzt, nie gespeichert |
| Hevy | Freigabelink `hevy.com/routine/…` / `hevy.com/folder/…` | ❌ ehrlich abgelehnt | Die Seite lädt Daten clientseitig von einem internen Endpunkt, der ohne Hevys eigenen Web-Schlüssel 401 liefert. Das zu umgehen wäre eine Umgehung der Zugangsbeschränkung. Angeboten werden API-Schlüssel, CSV oder Text |
| Hevy | CSV-Export (Trainingsverlauf) | ✅ | Letzte Einheit je Workout wird als Tag übernommen, mit Hinweis |
| Strong | CSV-Export | ✅ | Links öffnen nur die App, keine öffentlichen Plandaten |
| Boostcamp, JEFIT, Fitbod | Text kopieren | ✅ Text / ❌ Link | Keine offizielle öffentliche Schnittstelle |
| Spotter | `https://<Domain>/share/plan/<Token>` | ✅ | Eigene Freigabe (siehe unten) |
| Spotter | JSON-Datei (`format: "spotter-plan"`, Version 1), Download über „Als Datei exportieren" | ✅ | |
| Beliebig | Freier Text, CSV (Komma/Semikolon/Tab), JSON | ✅ | |
| PDF, Screenshot | – | ❌ ehrlich abgelehnt | Kein zuverlässiges Auslesen ohne Bildanalyse/OCR; es ist kein KI-Anbieter angebunden. Hinweis: Text kopieren |

## Übernommene Daten

| Feld | AP-Link | Hevy-API | CSV | Text | Spotter |
|---|---|---|---|---|---|
| Planname, Tage, Reihenfolge | ✅ | ✅ (Ordner/Routinen) | ✅ | ✅ | ✅ |
| Übungen, Sätze | ✅ | ✅ | ✅ | ✅ | ✅ |
| Wiederholungen/-bereich | ✅ | ✅ (`rep_range`) | ✅ | ✅ | ✅ |
| RIR / RPE | – | – | ✅ (RPE) | ✅ | ✅ |
| Pause | – | ✅ | – | ✅ | ✅ |
| Notizen | – | ✅ | ✅ | ✅ | nur wenn der Ersteller sie freigibt |
| Supersätze | – | ✅ | – | ✅ (A1/A2) | ✅ |
| Gewichte | – | ✅ (als Startgewicht) | ✅ | ✅ | nie |
| Aufwärm-, Drop-, Versagenssätze | – | ✅ | ✅ | ✅ | Satzstil |
| Dauer (Halteübungen) | – | ✅ | ✅ | ✅ | – |

- RPE wird in RIR umgerechnet (RIR = 10 − RPE, mit Hinweis). Versagenssätze → RIR 0.
- Fehlt etwas, bleibt es leer bzw. wird als „fehlt" in der Vorschau gelistet. Ergänzt Spotter einen Wert (Standard aus der Übungsbibliothek, sonst 3 × 8–12, 90 s), ist er als **„ergänzt durch Spotter"** markiert und jederzeit änderbar. RIR wird nie ergänzt.
- Startgewichte werden gespeichert (`planned_exercises.start_weight_kg`), aber im Training noch nicht vorbelegt (bekannte Grenze).

## Übungszuordnung

`src/lib/domain/import/matching.ts` vergleicht mit Katalognamen und Synonymen (Deutsch/Englisch), normalisiert Schreibweisen, Umlaute, Abkürzungen (KH, LH, SZ …), Gerätemarken und Füllwörter und erkennt Varianten (schräg, sitzend, einarmig, eng, rumänisch …) sowie das Gerät (Kurzhantel, Langhantel, Kabel, Maschine, Multipresse …).

- Abweichendes Gerät oder abweichende Variante kostet Punkte und wird als Konflikt angezeigt; so wird z. B. Kurzhantel-Bankdrücken nie automatisch Langhantel-Bankdrücken.
- „Zugeordnet" nur bei klarem Abstand zum zweitbesten Kandidaten, sonst „unsicher" (mit Vorschlägen) oder „nicht zugeordnet".
- Nicht zugeordnete Übungen blockieren das Speichern nicht mehr (seit 10.12.2026, `auto-custom.ts`): Ohne Auswahl legt Spotter sie beim Speichern als **eigene Übung** an. Die Vorschau zeigt sie als „Neue eigene Übung“ und zählt sie („N neue eigene Übungen“); Vorschlag wählen, andere Übung suchen, selbst anlegen oder entfernen geht weiterhin.
  - Keine Duplikate: gleicher Name (Schreibweise egal) = eine Übung, auch über mehrere Tage. Gibt es schon eine eigene Übung mit dem Namen, wird sie bereits bei der Zuordnung erkannt bzw. beim Speichern wiederverwendet; eine archivierte wird wiederhergestellt.
  - Name und Ausstattung aus der Quelle. Zielmuskeln und Bewegung nur von einer ähnlichen Katalogübung (Ähnlichkeit ≥ 55), die Notiz der Übung nennt sie („bitte prüfen“). Sonst bleiben die Zielmuskeln leer und die Übungsseite zeigt „unbekannt – bitte ergänzen“.
  - Wird der Import nicht gespeichert (Fehler, Duplikat-Warnung), werden die gerade angelegten Übungen wieder entfernt. Höchstens 300 eigene Übungen je Konto. Keine Datenbankänderung.

## Prüfung in der Vorschau (seit 10.12.2026)

- Importierte Pläne bleiben originalgetreu. Nur echte Fehler (z. B. dieselbe Übung zweimal an einem Tag) blockieren das Speichern.
- Gesundheitliche Angaben (Einschränkungen, ausgeschlossene Übungen) stehen immer sichtbar in einem eigenen Kasten, je Übung einmal.
- Ausstattung (`src/lib/domain/training/equipment.ts`): Fitnessstudio = übliche Studioausstattung angenommen (gespeichert als leere Liste), daher keine Equipment-Warnung, sondern der Hinweis, dass Spotter die Geräte des Studios nicht kennt. Homegym = genau die angegebenen Geräte; fehlt eines, nennt die Warnung das Gerät und blockiert nicht. Eigene Übungen ohne Ausstattungsangabe lösen keine Warnung aus. Unsichere Zuordnungen erscheinen weiter als „bitte prüfen“.

## Optionale Optimierung

Nach dem Import: Original behalten, analysieren, wissenschaftlich optimieren, an Ziele anpassen, an verfügbare Zeit anpassen, Muskelprioritäten stärker gewichten. Jede Änderung erscheint einzeln mit Begründung und Quelle (`docs/knowledge/training.md`) und wird nur übernommen, wenn sie angehakt und bestätigt wird.

## Teilen

- Im Trainingsbereich „Teilen" → Link erzeugen, kopieren, über das Teilen-Menü senden, QR-Code, widerrufen.
- Token: 18 Zufallsbytes (`gen_random_bytes`), URL-sicher, nicht erratbar. Max. 20 aktive Links je Nutzer.
- Inhalt ist eine feste Momentaufnahme (Planversion) **ohne** Gewichte, Körperdaten, Verlauf; Notizen nur, wenn beim Erstellen angehakt.
- Öffentliche Vorschau ohne Konto (`noindex`). „Plan importieren" ohne Konto merkt sich den Link 14 Tage in einem httpOnly-Cookie; nach Registrierung/Login erscheint der Plan auf „Heute" und „Training" zum Import.
- Widerrufene Links zeigen „Freigabe nicht verfügbar".

## Sicherheit

- Externe Abrufe nur serverseitig (`src/server/safe-fetch.ts`): nur HTTPS/Port 443, Host-Allowlist (nur `alphaprogression.com`), jede Weiterleitung (max. 3) erneut geprüft, DNS-Prüfung jeder Zieladresse beim Verbindungsaufbau (keine privaten, Loopback-, Link-Local-, CGNAT-, Multicast-Adressen, IPv6-Sonderbereiche; `src/lib/net/ip.ts`), 1 MB Größenlimit, 8 s Timeout, keine Zugangsdaten in URLs.
- Importierte Inhalte gelten als nicht vertrauenswürdig: Steuer- und Bidi-Zeichen werden entfernt, Längen begrenzt (Namen 120, Notizen 500 Zeichen, 7 Tage, 15 Übungen/Tag, Text 50 000 Zeichen, Datei 512 KB), alles wird mit Zod geprüft und als Text gerendert. Inhalte gehen an keine KI, Prompt-Injection hat daher keinen Angriffspunkt.
- Speichern in einer Transaktion (`import_training_plan`), idempotent über eine Import-ID, Duplikatschutz über SHA-256 des Inhalts (erneuter Import nur nach Bestätigung).
- RLS: `plan_imports` und `plan_shares` nur für den Eigentümer; Freigaben öffentlich nur über `get_shared_plan` (nur nicht widerrufene). Rate-Limit 20 Analysen/10 min je Nutzer (pro Server-Instanz).

## Tests

- Unit: Parser (AP-HTML mit Fixture im echten Seitenaufbau, Text, CSV Hevy/Strong, JSON, Hevy-API), Linkerkennung, Zuordnung inkl. Variantenschutz, Entwurf/Zusammenfassung, Optimierung, IP-Sperrliste.
- Integration (`tests/integration/plan-import-share.test.ts`): Import inaktiv/aktiv, Idempotenz, Duplikat, Rollback, fremder Zugriff, Snapshot ohne Gewichte, Notizen nur auf Wunsch, Widerruf, ungültige Tokens.
- E2E (`e2e/plan-import.spec.ts`, Ersatzdienst `e2e/import-mock.mjs` auf Port 4600; Server mit `AP_BASE_URL=http://127.0.0.1:4600 HEVY_API_BASE_URL=http://127.0.0.1:4600` starten): AP-Link mit Zuordnung und Duplikat, nicht unterstützte Links, Text-Import mit Supersätzen/RPE, Hevy-API mit Ordnerwahl und bewusstem Ersetzen, Teilen ohne Konto, Import nach Registrierung, Widerruf.

## Bekannte Grenzen

- Der echte Alpha-Progression-Abruf konnte aus der Cloud-Testumgebung nicht getestet werden (Netzwerkregel); geprüft wurde die Seitenstruktur des echten Links im Browser und gegen eine nachgebaute Fixture. Ändert AP den Seitenaufbau, meldet der Import „Format nicht erkannt" statt falscher Daten.
- Hevy-Freigabelinks bleiben ohne offizielle Schnittstelle nicht importierbar.
- Rate-Limit ist pro Server-Instanz im Speicher, nicht global.
- Startgewichte werden noch nicht im Training vorbelegt.
- Dauer und Wochenvolumen in der Vorschau enthalten neue eigene Übungen erst nach dem Speichern.
- `AP_BASE_URL`/`HEVY_API_BASE_URL` sind nur für Tests und akzeptieren ausschließlich `http://127.0.0.1` bzw. `localhost`.
