# Technische und rechtliche Abhängigkeiten

Status: ✅ erledigt · ⏳ offen, blockiert spätere Phase · ⚠️ vor öffentlichem Start nötig.
Rechtliche Punkte sind Hinweise, keine Rechtsberatung – alle ⚠️-Punkte brauchen eine fachkundige Prüfung.

## Technisch
| Abhängigkeit | Wofür | Status | Wer |
|---|---|---|---|
| GitHub-Repo `spotter` | Code | ✅ | – |
| Supabase-Cloud-Projekt (Region EU, z. B. Frankfurt) | Produktion/Staging-DB, Auth | ⏳ vor erstem Deploy | Jason: Projekt anlegen, URL + Publishable Key + Secret Key sicher übergeben |
| Hosting (z. B. Vercel, EU-Region für Functions) | App-Betrieb | ⏳ vor erstem Deploy | Jason: Entscheidung + Konto |
| E-Mail-Versand (SMTP, z. B. Postmark/Brevo) | Bestätigungs- und Reset-Mails in Produktion (Supabase-Standard-SMTP ist stark limitiert) | ⏳ vor Beta | Jason |
| Open Food Facts API | Lebensmittel-DB, Barcode (Phase 3) | frei nutzbar, User-Agent mit App-Name nötig | – |
| KI-Anbieter (Provider-abstrahiert) | Coach (Phase 4) | ⏳ | Jason: Anbieter + API-Schlüssel (nur serverseitig) |
| Zahlungsanbieter (Web z. B. Stripe/Paddle; nativ App-Store-Abrechnung) | Pro-Abo 6,99 € (Phase 6) | ⏳ | Jason: Anbieter wählen, Händlerkonto |
| Garmin Connect Developer Program | Garmin-Daten (Phase 5) | ⏳ Antrag/Freigabe durch Garmin nötig | Jason: Bewerbung |
| Android Health Connect | Google/Android-Gesundheitsdaten | ⏳ nur in nativer Android-App möglich; Freigabe der Berechtigungen im Play Store | – |
| Google-Health-Web-APIs | Web-Zugriff auf Google-Gesundheitsdaten | ⏳ aktuellen Stand prüfen (Google Fit APIs sind abgekündigt) | Recherche vor Phase 5 |
| Apple HealthKit | iOS-Gesundheitsdaten | ⏳ nur in nativer iOS-App | – |

## Rechtlich / organisatorisch
| Thema | Inhalt | Status |
|---|---|---|
| Gesundheitsdaten (DSGVO Art. 9) | Ausdrückliche Einwilligung (umgesetzt im Onboarding, mit Historie in `consents`), Zweckbindung, Löschung/Export (umgesetzt) | ⚠️ Texte juristisch prüfen |
| Datenschutz-Folgenabschätzung (Art. 35) | Bei Gesundheitsdaten in größerem Umfang wahrscheinlich erforderlich | ⚠️ |
| Auftragsverarbeitung (Art. 28) | AVV mit Supabase, Hosting, E-Mail-Dienst, KI-Anbieter; Drittlandtransfer prüfen | ⚠️ |
| Datenschutzerklärung, Nutzungsbedingungen | Entwürfe unter `/legal/*`, als ungeprüft gekennzeichnet | ⚠️ |
| Impressum | Anbieterkennzeichnung (§ 5 DDG) | ⚠️ fehlt noch, Angaben von Jason nötig |
| Medizinprodukt-Abgrenzung (MDR) | Keine Diagnose-/Therapieaussagen; App gibt allgemeine Trainings- und Ernährungsempfehlungen | ⚠️ Formulierungen prüfen |
| Altersgrenze | Nur ab 18 (technisch erzwungen) | ✅ |
| Abo-Recht | Widerrufsbelehrung, Kündigungsbutton, Preisangaben inkl. MwSt. | ⚠️ Phase 6 |
| Open Food Facts | Daten unter ODbL (Namensnennung, Share-Alike für abgeleitete Datenbanken), Bilder CC BY-SA | ⏳ Phase 3 umsetzen |
| Marke „Spotter" | Namensprüfung (DPMA/EUIPO, App-Stores, Domain); Name ist zentral in `src/config/brand.ts` änderbar | ⚠️ |
