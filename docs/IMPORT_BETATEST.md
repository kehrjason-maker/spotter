---
title: Betatest 10.12.2026 – Plan-Import
tags: [spotter, betatest, import, bugfix]
date: 2026-12-10
---

# Betatest 10.12.2026: Plan-Import – Ursachen, Änderungen, Tests

Grundlage: Rückmeldungen aus einem echten Betatest am 10.12.2026 (Import eines Alpha-Progression-Plans, Fitnessstudio, Knie-Einschränkung). Zuerst wurden die Ursachen im Code und in den echten Daten der Cloud-Datenbank ermittelt (nur lesend, ohne Körper- oder Trainingswerte), danach geändert. Keine Datenbankänderung, keine Migration.

## Befund aus den echten Daten (Cloud, lesend)

- Zwei Importe am 10.12. (13:27 und 14:39 Uhr UTC), beide **mit Aktivierung**: Der generierte Plan wurde in derselben Transaktion deaktiviert, der importierte aktiviert. Pro Nutzer war immer genau ein Plan aktiv. Die Datenbank-Logik war also korrekt.
- Bei **beiden** Testkonten: `location = gym`, `equipment = []`. Gespeicherte Planhinweise: über 30× „… benötigt nicht verfügbares Equipment“ (Hip-Thrust-Maschine, Bulgarische Kniebeuge, Beinstrecker, Beinbeuger sitzend, Rückenstrecker, aber auch Latziehen, alle Kabelübungen …), jede Übung doppelt, weil sie an zwei Tagen vorkam.
- Importierte Pläne waren **flexibel** (keine Wochentage). Es wurde **kein Training gestartet** (keine `workout_sessions`).
- Technischer Fehler kurz nach dem zweiten Import: React-Hydration-Fehler #418 auf `/training/builder` (iOS Chrome). Ursache nicht eindeutig geklärt (siehe offene Punkte).

## 1. Auffindbarkeit des Imports

**Ursache:** Mit aktivem Plan war „Plan importieren“ nur im ⋯-Menü neben „Dein Plan“ und als unauffälliger Textknopf unten in „Meine Pläne“ erreichbar.

**Änderung:**
- Trainingsseite → „Dein Plan“: sichtbarer Knopf **„Plan importieren“** neben „Plan bearbeiten“ und „Meine Pläne“. Der doppelte Menüeintrag ist entfernt (kein verschachteltes Menü mehr für den Import).
- „Meine Pläne“ (Planverwaltung): oben zwei gleichrangige Knöpfe **„Plan importieren“** und **„Selbst erstellen“**.

## 2. Anzeige nach dem Import

**Untersucht:** Speichern (`import_training_plan` → `create_training_plan`, deaktiviert den alten Plan in derselben Transaktion; eindeutiger Index `training_plans_one_active`), Aktivieren (`activate_training_plan`), Cache (`"use cache: private"` der Tabs „Heute“ und „Training“ mit 300 s Client-Cache, `revalidatePath` in der Server-Action, `FreshOnReturn`), Service Worker (cacht keine personalisierten Seiten), Client-Zustand (Next.js hält besuchte Seiten in `<Activity>`).

**Ergebnis:**
- Datenbank: korrekt (siehe Befund).
- Cache: In Chromium (Pixel 7, iPhone-SE-Größe, Desktop) zeigten **alle** geprüften Wege sofort den neuen Plan: Erfolgsknopf, Zurück-Taste, Link „← Training“, Tab-Leiste, erst „Heute“ dann „Training“, Neuladen, langsame Verbindung (300 ms Latenz, 80 KB/s) und Doppeltippen. **Die veraltete Anzeige ließ sich nicht nachstellen.** Safari/iOS (WebKit) ist in der Cloud-Testumgebung nicht verfügbar.
- Gefundene Schwachstellen, die zum Eindruck „alter Plan“ passen und behoben wurden:
  - Nach dem Speichern blieb man auf der Importseite („Plan importiert“) und musste selbst weiter navigieren; die Importseite behielt außerdem ihren Zustand im Hintergrund.
  - Ein **neues Konto**, das vor dem Onboarding importiert, bekam beim Onboarding einen generierten Plan, der den importierten **stillschweigend ersetzte** (genau das Verhalten „importierter Plan verschwindet“).
  - „Warum dieser Plan?“ zeigte bei Studio-Nutzern weiterhin die falschen Equipment-Hinweise aus dem gespeicherten Plan.

**Änderung:**
- Nach „Speichern und aktivieren“ geht es direkt auf `/training?updated=imported` (Bestätigung, neuer Plan, Startknopf). Die Navigation ist ein normaler Seitenwechsel nach der Server-Action, die `/training` und `/today` neu validiert. Die Importseite setzt sich danach zurück.
- Erstes Onboarding mit bereits aktivem Plan erzeugt **keinen** Plan mehr (`completeOnboarding`); der Abschlussknopf heißt dann „Mit „<Plan>“ starten“.
- Gespeicherte Equipment-Hinweise älterer Pläne werden bei Studio-Nutzern nicht mehr angezeigt (`displayedPlanIssues`).

## 3. Equipment-Validierung

**Ursache (eindeutig):** Das Onboarding speichert beim Fitnessstudio absichtlich eine **leere Geräteliste** (`equipment: input.location === "gym" ? [] : …`, „Studio = alles“). Die Prüfung beim Import und im Plan-Builder (`getManualContext`) und die Alternativen im Training (`getTrainingContext`) lasen diese leere Liste aber als „**nichts vorhanden**“. Dadurch war für Studio-Nutzer jede Übung außer Körpergewichtsübungen „ohne Equipment“. Nur der Generator war korrekt (er nutzt im Onboarding die volle Studioliste). Die Zuordnung der fünf genannten Übungen war richtig (Hip-Thrust-Maschine → `hip_thrust_machine`, Bulgarische Kniebeuge → `bulgarian_split_squat`, Beinstrecker → `leg_extension`, Beinbeuger sitzend → `seated_leg_curl`, Rückenstrecker/Hyperextension → `back_extension`).

**Änderung:**
- Eine zentrale Funktion `availableEquipment(location, equipment)` in `src/lib/domain/training/equipment.ts` für Import, Plan-Builder und Übungsalternativen.
- Unterscheidung:
  - **Fitnessstudio (Geräteverfügbarkeit unbekannt):** übliche Studioausstattung wird angenommen, keine Warnung. In der Vorschau steht ehrlich: Spotter kennt die Geräte deines Studios nicht; fehlt eines, Übung im Training tauschen.
  - **Homegym (tatsächlich fehlend):** Warnung nennt das Gerät („Beinstrecker benötigt Maschinen (laut deinen Angaben zur Ausstattung nicht vorhanden).“), blockiert das Speichern nicht.
  - **Fehlerhafte Zuordnung:** weiterhin als „bitte prüfen“ an der Übung, mit Vorschlägen.
- Gleiche Hinweise erscheinen nur noch einmal (vorher je Tag erneut).
- Gesundheitliche Einschränkungen: eigener, immer sichtbarer Kasten „Deine gesundheitlichen Angaben“, je Übung einmal, mit Hinweis, dass der Plan originalgetreu bleibt und die Übung getauscht werden kann. Blockiert nicht.

## 4. Speichern und Aktivieren

**Ursache:** Bei vorhandenem aktivem Plan musste man zuerst in einer Auswahl „Nur speichern“ oder „Als aktiven Plan verwenden“ wählen; „Import bestätigen“ ohne Wahl meldete nur einen Fehler. Darüber standen (bei Studio-Nutzern) über 30 Warnkästen, die den Knopf auf dem Handy weit nach unten schoben. Die Erfolgsseite nannte „Training → Gespeicherte Pläne“, das so nicht heißt.

**Änderung:**
- Zwei eindeutige Knöpfe: **„Speichern und aktivieren“** (Hauptaktion) und **„Nur speichern“** (nur wenn schon ein Plan aktiv ist). Darunter steht, was mit dem bisherigen Plan passiert.
- Erfolgsbestätigung auf der Zielseite: „Plan importiert und aktiviert …“ bzw. „Plan importiert und gespeichert. Er ist noch nicht aktiv …“ mit „Diesen Plan aktivieren“.
- Mehrfaches Tippen: Sperre im Client plus die vorhandene Idempotenz über die Import-ID auf dem Server (getestet: Doppelklick legt genau einen Plan an).
- Höchstens ein aktiver Plan: weiterhin durch den eindeutigen Index garantiert (getestet).

## 5. Training direkt starten

**Ursache:** Der empfohlene Tag war oben startbar, alle anderen Einheiten nur nach Aufklappen in der Liste „Einheiten“. Die Seite des aktiven Plans (über „Dein Plan“ oder „Meine Pläne“) zeigte „Aktiver Plan“, aber **keinen** Startknopf. „Heute“ bot keine Auswahl.

**Änderung:**
- Trainingsseite: „Andere Einheit wählen“ mit allen Einheiten des aktiven Plans als Auswahl direkt über dem Startknopf; Empfehlung bleibt vorausgewählt (zentrale Logik `trainingState`).
- Seite des aktiven Plans: jeder Trainingstag hat „<Tag> starten“.
- „Heute“: Link „Andere Einheit wählen“ (bzw. am Ruhetag „Trotzdem trainieren: Einheit wählen“).
- Laufende Einheiten: „Training fortsetzen“ hat weiterhin Vorrang (getestet, auch nach Neuladen).

## Testergebnisse (Cloud-Umgebung, lokale Supabase, Produktions-Build)

- Typecheck, Lint: grün. Build: grün.
- Unit: 621 Tests grün (neu: `training/__tests__/equipment.test.ts` mit den fünf Betatest-Übungen, `import/__tests__/notices.test.ts`).
- Integration (RLS, Import, Freigaben): 71 grün.
- Neue E2E-Regressionstests `e2e/import-regression.spec.ts`, Projekte mobil (Pixel 7), kleines Handy (iPhone-SE-Größe, Chromium) und Desktop: 9/9 grün. Abgedeckt:
  - Import bei bereits aktivem Plan, Fitnessstudio, Knie-Einschränkung (keine Equipment-Warnung, Knie-Hinweis je Übung einmal)
  - Speichern mit Aktivierung, Doppeltippen (genau ein neuer Plan), langsame Verbindung (nur Chromium-Emulation)
  - Sofort richtiger Plan auf „Training“ und „Heute“ trotz vorher gefülltem Tab-Cache
  - Andere Einheit wählen und starten, laufende Einheit fortsetzen, Neuladen, erneutes Anmelden
  - Nur speichern → später aktivieren → genau ein aktiver Plan, Start auf der Planseite
  - Homegym ohne Maschinen: benannte Warnung, Speichern nicht blockiert
  - Neues Konto: Import vor Onboarding bleibt aktiv
- Bestehende E2E-Specs Plan-Import, Plan-Bibliothek, Plan-Builder, Workout, Trainingsstatus, Erster Start, Tab-Aktualität, Training First, Shortcuts auf allen drei Projekten: 57/57 grün. Komplette Suite (mobil) bis „Wochenbericht“: grün bis auf `adaptive.spec` „ohne genug Daten“ (schlägt auch auf `main` fehl, unabhängig).

## Nicht getestet / offene Punkte

- **iPhone Safari, Chrome auf iOS und installierte PWA:** nicht getestet (keine echten Geräte und kein WebKit in der Cloud). Die veraltete Anzeige nach dem Import ist deshalb **nicht nachweislich behoben**: Sie ließ sich in Chromium nicht nachstellen; behoben sind die gefundenen Ursachen, die zum Eindruck führen können. Bitte auf dem iPhone prüfen: Import mit „Speichern und aktivieren“ → stimmt „Training“ und danach „Heute“ sofort?
- Hydration-Fehler #418 auf `/training/builder` (iOS Chrome, 14:40 Uhr) nicht nachgestellt.
- Die Ausstattung eines Studios kann man nicht einzeln angeben; fehlt ein Gerät, muss man die Übung im Training tauschen.
- Bereits gespeicherte Planversionen enthalten die falschen Equipment-Hinweise weiterhin in der Datenbank; sie werden nur nicht mehr angezeigt (keine Datenänderung ohne Freigabe).
