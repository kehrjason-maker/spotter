# Training – Grundlagen der Engine

Code: `src/lib/domain/training/*`, `src/lib/domain/progression/engine.ts` · Engine-Version 1.0.0

## Volumen
- **Regel**: Wochenvolumen in „effektiven Sätzen" je Muskelgruppe. Basis: Einsteiger 8, Fortgeschritten 11, Erfahren 13 Sätze (große Muskeln); kleine Muskeln 60 %, mittlere 90 %. Kraftfokus ×0,85, allgemeine Fitness ×0,8.
- **Grundlage**: Dosis-Wirkungs-Beziehung zwischen Wochensätzen und Hypertrophie; ≥10 Sätze/Woche tendenziell größere Zuwächse als weniger.
  - Schoenfeld BJ, Ogborn D, Krieger JW. Dose-response relationship between weekly resistance training volume and increases in muscle mass: a systematic review and meta-analysis. *J Sports Sci.* 2017;35(11):1073–1082.
- **Fraktionale Zählung**: Direkte Sätze zählen 1,0, indirekte (sekundäre Muskeln) 0,5.
  - Pelland JC et al. The resistance training dose response: meta-regressions exploring the effects of weekly volume and frequency on muscle hypertrophy and strength gain. Preprint SportRxiv 2024 **[prüfen: Peer-Review-Status, endgültige Zahlen]**.
- **Prioritäten** (Produktentscheidung auf Basis der Dosis-Wirkung): priorisierte Muskeln +50 % (mind. +4 Sätze), gedeckelt (14/19/22); übrige Muskeln −10 % für das Ermüdungsbudget, nie unter das Erhaltungsminimum.
- **Erhaltung**: Muskelmasse lässt sich mit deutlich reduziertem Volumen erhalten → Untergrenze 4 Sätze (große Muskeln).
  - Bickel CS, Cross JM, Bamman MM. Exercise dosing to retain resistance training adaptations in young and older adults. *Med Sci Sports Exerc.* 2011;43(7):1177–1187.

## Frequenz
- **Regel**: Split nach Trainingstagen (2–3 Ganzkörper, 4 Ober/Unter, 5 Ober/Unter+PPL, 6 PPL), jede Muskelgruppe möglichst ≥2×/Woche; kleine priorisierte Muskeln bekommen zusätzliche Einheiten, wenn sie nativ <3×/Woche trainiert würden.
- **Grundlage**: ≥2×/Woche je Muskelgruppe ist bei gleichem Volumen mindestens gleichwertig; Frequenz hilft vor allem, hohes Volumen sinnvoll zu verteilen.
  - Schoenfeld BJ, Ogborn D, Krieger JW. Effects of resistance training frequency on measures of muscle hypertrophy: a systematic review and meta-analysis. *Sports Med.* 2016;46(11):1689–1697.
  - Grgic J, Schoenfeld BJ, Davies TB, et al. Effect of resistance training frequency on gains in muscular strength: a systematic review and meta-analysis. *Sports Med.* 2018;48(5):1207–1220.

## Intensität / Nähe zum Muskelversagen
- **Regel**: Ziel-RIR 1 (Einsteiger 2); schwere Grundübungen für Beine/Rücken +1 RIR. Kein geplantes Training bis zum Versagen.
- **Grundlage**: Hypertrophie steigt mit der Nähe zum Versagen, Kraft kaum; Training bis zum Versagen ist nicht nötig.
  - Refalo MC, Helms ER, Trexler ET, Hamilton DL, Fyfe JJ. Influence of resistance training proximity-to-failure on skeletal muscle hypertrophy: a systematic review with meta-analysis. *Sports Med.* 2023;53(3):649–665.
  - Robinson ZP, Pelland JC, Remmert JF, et al. Exploring the dose–response relationship between estimated resistance training proximity to failure, strength gain, and muscle hypertrophy: a series of meta-regressions. *Sports Med.* 2024 **[prüfen: Band/Seiten]**.

## Satzpausen
- **Regel**: Kraft-Grundübungen 180 s, Grundübungen 120–150 s, Isolation 60–90 s; in kurzen Einheiten (≤40 min) 30 s kürzer, mindestens 60 s.
- **Grundlage**: Längere Pausen (>60 s) zeigen einen kleinen Vorteil für Hypertrophie.
  - Singer A, Wolf M, Generoso L, et al. Give it a rest: a systematic review with Bayesian meta-analysis on the effect of inter-set rest interval duration on muscle hypertrophy. *Front Sports Act Living.* 2024 **[prüfen: Band/Artikelnummer]**.

## Progression
- **Regel**: Doppelte Progression – erst Wiederholungen bis zum oberen Ende des Bereichs bei Ziel-RIR, dann Gewicht um das übungsspezifische Inkrement erhöhen. Deload nur leistungsbasiert (wiederholter Leistungsabfall), nicht nach starrem Kalender. **Produktentscheidung**, gängige Praxis.
- **e1RM**: Epley-Formel `1RM = Gewicht × (1 + Wdh/30)`, nur bis 15 Wiederholungen inkl. Reserve (RIR) ausgewertet. Epley B. *Poundage Chart.* Boyd Epley Workout, Lincoln NE, 1985 **[prüfen]**.

## Sicherheit
- Einschränkungen (Gelenke) schließen belastende Übungen aus; ausgeschlossene Übungen werden nie geplant.
- Die Engine ersetzt keine ärztliche oder physiotherapeutische Beratung.
