# Foto-Erfassung von Mahlzeiten („Essen fotografieren“)

Stand: 2026-12-07 · Migrationen 0015/0016 · Anbieter austauschbar (`MEAL_SCAN_PROVIDER`), Standard Google Gemini 3 Flash (`gemini-3-flash-preview`, seit 08.12.2026 auf Wunsch von Jason) (Anthropic-Konto wurde deaktiviert). Einwilligung gilt je Anbieter; bei Wechsel wird neu gefragt

## Freischaltung per Code (Kostenkontrolle)
Jede Analyse kostet über den Anthropic-Schlüssel des Betreibers Geld. Deshalb ist die Foto-Erfassung nur für Konten nutzbar, die einen **Freischaltcode** eingelöst haben (Migration 0016, `feature_codes` / `feature_unlocks`, RPC `redeem_feature_code`). Eingelöst wird im Scanner selbst oder im Profil im Gutscheinfeld. Server, Korrektur-KI und Oberfläche prüfen die Freischaltung. Abschaltbar mit `MEAL_SCAN_REQUIRE_CODE=false`.

Neuen Code anlegen (Supabase → SQL Editor):
```sql
insert into public.feature_codes (code, feature, max_redemptions, valid_until, note)
values ('FOTO-NEUERCODE', 'meal_scan', 10, now() + interval '90 days', 'Beta-Gruppe');
```
Code sperren: `update public.feature_codes set active = false where code = '…';` · Nutzung ansehen: `select code, redeemed_count, max_redemptions from public.feature_codes;` · Freischaltung entziehen: `delete from public.feature_unlocks where user_id = '…' and feature = 'meal_scan';`

## Essen einsprechen (Sprache oder Text, Migration 0018)
Ernährung → **Essen einsprechen** (auch im Hinzufügen-Blatt und per `/nutrition?add=<slot>&mode=voice`) → Mikrofon antippen und sagen, was man isst → **Fertig** startet die Analyse direkt → Ergebnis prüfen/korrigieren wie beim Foto → **Eintragen** (6 s „Rückgängig“). Endet die Erkennung von selbst (Sprechpause), bleibt der Text zum Prüfen stehen und wird erst mit **Analysieren** geschickt. Der Text ist jederzeit änderbar; „Neu beschreiben“ behält ihn.
- **Sprache → Text** macht der Browser (Web Speech API, `webkitSpeechRecognition`/`SpeechRecognition`, `src/lib/nutrition/speech.ts`): Chrome/Android über Google, Safari/iOS über Apple (dort muss Siri/Diktieren aktiv sein). Spotter bekommt keine Tonaufnahme. Ohne Unterstützung (Firefox, teils iOS-Homescreen-App) erscheint ein Hinweis auf das Mikrofon der Tastatur; das Textfeld funktioniert immer.
- **Text → Lebensmittel**: `POST /api/meal-scan` mit Feld `text` statt `image` (max. 500 Zeichen, `normalizeMealText`). Eigene Systemanweisung (`textSystemPrompt`): genannte Mengen werden übernommen (enge Spanne), Haushaltsmaße umgerechnet, ohne Menge übliche Portion mit realistischer Spanne; nicht Genanntes (Öl, Zucker) nur als Rückfrage. Gleiches Ausgabeschema, gleiche Prüfung (`sanitizeScan`), gleiche Berechnung aus Referenzdaten.
- Gleicher Freischaltcode, gleiche Einwilligung (Text erweitert, Version `2026-12-meal-scan-3-*`, deshalb wird einmal neu gefragt) und gleiches Tageslimit wie die Foto-Analyse. Protokoll in `meal_scans` mit `kind = 'text'`; der Text selbst wird nicht gespeichert.
- Kosten (Schätzung, nicht gemessen): nur Text statt Bild, Eingabe ≈ 3.000–4.000 Tokens (Katalog), Ausgabe ≈ 300–1.500 → mit Gemini 3 Flash etwa 0,003–0,007 $ je Analyse.
- Grenzen: Erkennungsfehler der Spracherkennung („Kwark“) fängt die KI nur teilweise ab, deshalb ist der Text sichtbar und änderbar. Markenprodukte werden über die eigene Lebensmitteldatenbank gesucht, Nährwerte nie erfunden. Auf einem echten iPhone noch nicht getestet; automatisiert geprüft mit einer Attrappe der Spracherkennung (`e2e/meal-voice.spec.ts`).

## Ablauf
Ernährung oder Startseite → **Essen fotografieren** → (einmalig Einwilligung) → Foto aufnehmen oder aus der Galerie → optional zweites Foto aus anderem Blickwinkel → **Analysieren** → Ergebnis prüfen und korrigieren → **Eintragen**. Danach 6 Sekunden „Rückgängig“.

Einstiege: Knopf oben auf `/nutrition`, „Foto“ auf `/today` (`/nutrition?add=<slot>&mode=photo`), „Ganze Mahlzeit fotografieren“ im Hinzufügen-Blatt.

## Grundsatz: Die KI erkennt, Spotter rechnet
1. **Erkennung (KI):** Das Modell trennt die Bestandteile, schätzt je Bestandteil eine Menge **mit Spanne** (g, low/high) und begründet sie, markiert Sicherheit (erkannt/wahrscheinlich/unsicher) und Sichtbarkeit (sichtbar/teilweise/angenommen) und stellt bis zu 3 Rückfragen zu verdeckten Kalorien (Öl, Soße, Zucker).
2. **Zuordnung (deterministisch):** Jeder Bestandteil verweist auf einen Referenzeintrag (USDA FoodData Central SR Legacy, 161 Grundlebensmittel mit Zubereitungsart: roh/gekocht/gebraten/frittiert). Verpackte Produkte werden zuerst über Barcode bzw. Marke+Produkt in der eigenen Lebensmitteldatenbank gesucht; ein vom Foto gelesenes Etikett gilt nur, wenn es plausibel ist (kcal vorhanden, P+K+F ≤ 100 g/100 g) und wird als „vom Etikett gelesen – bitte prüfen“ markiert.
3. **Nährwerte (Spotter):** `Menge × Wert pro 100 g` aus der Referenz – die KI liefert **nie** Nährwerte. Ohne passende Referenz bleibt ein Bestandteil „ohne Nährwerte“ (nicht 0) und muss vor dem Speichern ersetzt oder entfernt werden.
4. **Bereich statt Scheingenauigkeit:** Plausibler Bereich = Quadratsumme der Einzelspannen plus Anteil offener Rückfragen, auf 10 kcal gerundet, nur angezeigt wenn ≥ 60 kcal bzw. ≥ 10 % breit. Dazu „Größte Unsicherheit: …“. Keine Prozent-Genauigkeitsangaben.

Code: `src/lib/domain/nutrition/meal-scan/` (Schema/Validierung, Referenzen, Entwurf/Berechnung, Korrektur-Parser, Kosten/Limits; 40 Unit-Tests), Server `src/server/meal-scan/`, Route `src/app/api/meal-scan/route.ts`, Oberfläche `src/components/nutrition/meal-scanner.tsx`.

## Korrigieren
- Portion: Klein/Mittel/Groß (aus der Spanne), „g setzen“ für gewogene Mengen (gilt dann als exakt).
- Austauschen, Entfernen, Hinzufügen (Grundlebensmittel + eigene Datenbank), Rückgängig (20 Schritte).
- Freitext: lokal verstanden ohne KI-Kosten u. a. „200 g Reis“, „ohne Öl“, „Pute statt Rind“, „kein Rind sondern Pute“, „nur die Hälfte“, „doppelt Reis“, „1 EL Olivenöl dazu“, „plus Cola Zero“. Was der lokale Parser nicht versteht, übersetzt die KI einmalig in dieselben Operationen (Korrektur-Kontingent). Angaben des Nutzers haben immer Vorrang.
- Ähnelt das Ergebnis einer gespeicherten Mahlzeit, wird sie zum direkten Eintragen angeboten. „Als Vorlage speichern“ legt eine neue Mahlzeit an.

## Personalisierung (nur mit eigener Einwilligung)
Häufige Lebensmittel mit üblicher Menge, systematische eigene Korrekturen (Median-Verhältnis ≥ 15 % Abweichung, mind. 2×) und Namen gespeicherter Mahlzeiten gehen als **Hinweis** in die Anfrage. Keine Körper- oder Gesundheitswerte. Keine Nutzung zum Training externer Modelle.

## Datenschutz
- Foto wird im Browser verkleinert (max. 1280 px), als JPEG neu kodiert → EXIF/GPS entfernt, Ausrichtung korrigiert. Es wird **nirgends gespeichert** (weder Server noch Datenbank), nur für die eine Anfrage übertragen.
- Gespeichert in `meal_scans`: erkannte Bestandteile, Mengen, finale Korrektur, Tokens, Kosten, Dauer, Fehler. Nutzer kann lesen und löschen (Profil → „Scan-Verlauf löschen“), nicht schreiben. Teil des Datenexports.
- Einwilligungen `ai_meal_scan` und `ai_meal_scan_personalization`, widerrufbar im Profil. Ohne Einwilligung keine Übertragung (serverseitig geprüft).

## Betrieb
| Variable | Standard | Zweck |
|---|---|---|
| `GEMINI_API_KEY` | – | Pflicht beim Standardanbieter Gemini (nur Server). Nur mit aktivierter Abrechnung (kostenpflichtige Stufe) nutzt Google die Inhalte nicht zur Produktverbesserung |
| `ANTHROPIC_API_KEY` | – | Nur bei `MEAL_SCAN_PROVIDER=anthropic` |
| `SUPABASE_SECRET_KEY` | – | Pflicht: Limits, Kostenprotokoll, Duplikatschutz |
| `MEAL_SCAN_PROVIDER` | `gemini` | `anthropic`, `mock` nur lokal/Tests (in Produktion gesperrt), `off` schaltet ab |
| `MEAL_SCAN_MODEL` | leer | Standard: `gemini-3-flash-preview` (Gemini 3 Flash, $0,50/$3,00 je Mio. Token, Denkstufe „low“) bzw. `claude-haiku-5-5`; z. B. `gemini-3.1-flash-lite` für niedrigere Kosten |
| `MEAL_SCAN_EFFORT` | `low` | Denkaufwand des Modells |
| `MEAL_SCAN_REQUIRE_CODE` | `true` | Nur mit eingelöstem Freischaltcode |
| `MEAL_SCAN_DAILY_LIMIT_FREE` / `_PRO` | 3 / 10 | KI-Erfassungen pro Tag, Foto + Sprache/Text teilen einen Zähler (Beta mit `BETA_UNLOCK_ALL` = Pro) |

Schutz: Doppelte Anfragen (gleicher `requestKey`) liefern das vorhandene Ergebnis ohne neue Kosten; parallele Anfragen desselben Nutzers werden abgewiesen; Abbrechen beendet die Anfrage beim Anbieter; Zeitlimit 55 s; Fehler des Anbieters zählen nicht gegen das Limit. Strukturierte Ausgabe per Schema, danach serverseitige Prüfung (`sanitizeScan`: Mengen ≤ 3 kg, low ≤ g ≤ high, max. 20 Bestandteile, unbekannte Referenzen verworfen).

## Genauigkeit
**Nicht gemessen.** Es gibt noch keinen Datensatz mit gewogenen Mahlzeiten, und die Testumgebung hat keinen Zugang zum KI-Anbieter. Werte aus Studien oder Werbeaussagen anderer Apps werden hier bewusst nicht übernommen.

Messen: `data/meal-scan-eval/meals.json` mit ≥ 20 gewogenen Mahlzeiten anlegen (Fotos unter `data/meal-scan-eval/fotos/`, nicht im Repository), dann `ANTHROPIC_API_KEY=… pnpm meal-scan:eval`. Ausgabe: mittlerer absoluter kcal-Fehler, mittlerer %-Fehler, Verzerrung, Anteil „wahrer Wert im angezeigten Bereich“, Protein-Fehler, Median-Dauer, mittlere Kosten; Ergebnis als `results-<datum>.json`. Hinweis: Das Skript schickt die Originaldatei, die App ein auf 1280 px verkleinertes JPEG.

```json
[{ "id": "m01", "photo": "fotos/m01.jpg", "weighed": [{ "name": "Reis gekocht", "grams": 212 }],
   "truth": { "kcal": 640, "proteinG": 42, "carbsG": 70, "fatG": 18 } }]
```

## Geschwindigkeit
Gemessen nur mit dem Test-Anbieter (Ablauf ohne Bildanalyse). Die echte Antwortzeit hängt vom Modell ab und ist **nicht gemessen**; das Eval-Skript und `meal_scans.duration_ms` liefern sie im Betrieb.

## Kosten (Schätzung, nicht gemessen)
Rechnung aus Token-Größen: Foto ≈ 1.600 Eingabe-Tokens (1280×960), Systemanweisung mit Katalog und Schema ≈ 3.000–4.000, Ausgabe inkl. Denken ≈ 1.500–3.500 Tokens.
- Claude Opus 5.5 ($4 / $20 pro Mio. Tokens): **≈ 0,05–0,10 $ pro Analyse**.
- Claude Haiku 5.5 ($0,10 / $0,50): **≈ 0,002–0,004 $ pro Analyse**.
Freitext-Korrekturen per KI kosten einen Bruchteil davon. Tatsächliche Kosten stehen pro Analyse in `meal_scans.cost_micro_usd` (Preis des tatsächlich antwortenden Modells).

## Schwächen und Grenzen
- Menge aus einem Foto ist grundsätzlich unsicher (Tiefe, Tellergröße, verdeckte Schichten); deshalb Spanne, Rückfragen und Waagen-Eingabe.
- Nur Gerichte aus den 161 Referenz-Grundlebensmitteln bzw. der eigenen Datenbank bekommen Nährwerte; zusammengesetzte Gerichte (Lasagne, Döner) werden in Bestandteile zerlegt oder bleiben „ohne Nährwerte“, bis der Nutzer ein Lebensmittel wählt.
- Etiketten-Werte vom Foto sind Lesungen, keine geprüften Produktdaten.
- Keine Offline-Analyse (die manuelle Erfassung funktioniert offline).
- Bilderkennung selbst ist in den automatischen Tests nicht geprüft (Mock); geprüft sind Ablauf, Berechnung, Validierung, Rechte und Datenschutz.
- Eine Aufbewahrungsfrist für den Scan-Verlauf ist nicht automatisiert (Löschen durch den Nutzer).
