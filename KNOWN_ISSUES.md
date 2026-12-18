# Bekannte Einschränkungen und offene Punkte

Stand: 2026-12-08, Release-Kandidat `0.9.0-beta.1`. Priorität: P0 Release-Blocker · P1 kritisch · P2 Qualität · P3 Feinschliff. Offene P0-Fehler im Code sind keine bekannt; die P0/P1-Punkte unten sind **externe Voraussetzungen**, die Code allein nicht lösen kann.

## Freigabe-relevant (extern, vor dem ersten Tester)

| Prio | Punkt | Auswirkung | Lösung |
|---|---|---|---|
| P0 | Keine verantwortliche Stelle / kein Impressum in den Rechtstexten | Rechtliche Voraussetzung für echte Tester fehlt | Jason ergänzt Angaben, fachliche Prüfung (RELEASE_CHECKLIST A1–A3) |
| P0 | Supabase Free: keine automatischen Datenbank-Backups | Bei einem Datenbankfehler wären Trainingsdaten der Tester nicht wiederherstellbar | Pro-Plan oder regelmäßiger `supabase db dump` (A5) |
| P1 | Standard-SMTP von Supabase (nur für Tests, stark begrenzt) | Bestätigungs- und Passwort-Mails kommen bei mehreren Testern evtl. nicht an | Eigenen SMTP-Anbieter in Supabase Auth eintragen (A4) |
| P1 | Kein Test auf echtem iPhone/Android | Safari-Eigenheiten (Tastatur, Homescreen-App, Kamera, Service-Worker-Update) nur emuliert geprüft | Gerätetest durch Jason vor/zu Beginn (A10) |
| P2 | Vercel-Preview nutzt die Produktionsdatenbank | Vorschau-Tests schreiben echte Daten | Keine Massentests auf Previews; getrennte Staging-DB bräuchte ein weiteres Supabase-Projekt |
| P2 | „Leaked password protection“ aus | Bekannt kompromittierte Passwörter werden nicht abgelehnt (Mindestlänge 8 gilt) | Im Supabase-Dashboard einschalten (A6) |

## Produkt

| Prio | Bereich | Einschränkung |
|---|---|---|
| P2 | Übungen | Keine Bilder/Animationen; 805 Bibliotheksübungen nur mit englischer Anleitung (gepflegte Übungen deutsch) |
| P2 | Training | Kein Scheibenrechner, keine Distanzübungen, nur kg (kein lb) |
| P2 | Plan | Generator ist regelbasiert (keine generative KI); Schwellen (Volumen, Restzeit) sind Produktannahmen, nicht mit echten Verläufen validiert. Keine Mesozyklen mit geplanter Entlastungswoche (nur Hinweis bei nachlassender Leistung) |
| P2 | Progression | Ohne RIR-Eingabe steigert Spotter erst nach zwei Einheiten im Zielbereich |
| P3 | Training | Wird die allererste Einheit abgebrochen, zeigt „Training“ an einem Ruhetag wieder „Heute ist nichts geplant“ (Start über „Trotzdem eine Einheit wählen“ oder „Freies Training“ möglich) |
| P2 | Ernährung | Produktsuche über Open Food Facts: höchstens 10 Suchen pro Minute (Vorgabe des Dienstes), Datenqualität je Produkt unterschiedlich; Barcode-Scan auf iPhone nur über die eingebaute Ersatzlösung (nicht auf echtem Gerät geprüft) |
| P2 | Ernährung 2.0 | Nicht auf einem echten iPhone geprüft (Barcode-Kamera, PWA, Einhandbedienung nur emuliert). Kein Mahlzeitfoto, kein Fasten, keine KI-Tagesanalyse. Rangfolge bei mehrdeutigen Begriffen hängt an Open-Food-Facts-Namen |
| P3 | Ernährung 2.0 | Bricht das Netz in den ersten Sekunden nach einem Speichern weg, wartet das Öffnen der Erfassung auf die Verbindung (keine Fehlerseite, nichts geht verloren) |
| P2 | KI-Erfassung (Foto/Sprache) | Experimentell, nur mit Freischaltcode; Genauigkeit nicht mit gewogenen Mahlzeiten gemessen |
| P3 | Beta-Zugang | Ein Einladungscode wird bei der Registrierung verbraucht, auch wenn die E-Mail nie bestätigt wird (neuen Code in `/admin` erzeugen) |
| P3 | Beta-Zugang | Gesperrte Tester: Konto über Supabase Auth sperren/löschen; ein eigener „Sperren“-Knopf in `/admin` fehlt |

## Technik und Messung

| Prio | Punkt |
|---|---|
| P2 | Lighthouse-TBT im Labor 460–530 ms auf Haupttabs (07.12. noch 235–355 ms; vor und nach diesem Release gleich, Ursache nicht untersucht) |
| P2 | Keine Real-User-Messung von LCP/INP; Performancewerte stammen aus Labormessungen (Chromium, emulierte Geräte), siehe BETA_READINESS.md |
| P2 | Fehlerprotokoll ohne automatische Benachrichtigung; Auswertung manuell in `/admin` bzw. Vercel |
| P3 | `app_errors` wird nicht automatisch nach 90 Tagen geleert (`select prune_app_errors();` manuell) |
| P3 | Content-Security-Policy erlaubt noch `'unsafe-inline'` für Skripte (Theme-Skript, Next-Inline-Skripte) |
