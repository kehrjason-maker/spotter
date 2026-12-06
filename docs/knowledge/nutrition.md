# Ernährung – Grundlagen der Engine

Code: `src/lib/domain/nutrition/*` · Engine-Version 1.0.0

## Grundumsatz
- Mifflin-St Jeor (Standard), Katch-McArdle wenn Körperfettanteil angegeben.
  - Mifflin MD, St Jeor ST, Hill LA, Scott BJ, Daugherty SA, Koh YO. A new predictive equation for resting energy expenditure in healthy individuals. *Am J Clin Nutr.* 1990;51(2):241–247.
  - Katch-McArdle: `BMR = 370 + 21,6 × fettfreie Masse (kg)`; Lehrbuchformel (McArdle, Katch & Katch, *Exercise Physiology*) **[prüfen: Auflage]**.

## Gesamtbedarf
- **Regel**: Grundumsatz × Alltagsfaktor (ohne Training) + Trainingsenergie separat über MET-Werte. So wird Training nicht doppelt gezählt (klassische PAL-Faktoren enthalten Sport bereits). **Produktentscheidung**.
- MET-Werte: Ainsworth BE, Haskell WL, Herrmann SD, et al. 2011 Compendium of Physical Activities: a second update of codes and MET values. *Med Sci Sports Exerc.* 2011;43(8):1575–1581. (Aktualisierung: Herrmann SD et al., 2024 Adult Compendium of Physical Activities, *J Sport Health Sci.* 2024 **[prüfen]**.)

## Defizit / Überschuss
- **Regel**: Defizit höchstens 25 % des Bedarfs und nie unter dem Grundumsatz; Überschuss beim Muskelaufbau moderat. Kein Defizit für Personen unter 18 (App ist ohnehin erst ab 18). **Produktentscheidung** (konservativ).
- Moderate Abnahmeraten (ca. 0,5–1 % Körpergewicht/Woche) zum Muskelerhalt:
  - Helms ER, Aragon AA, Fitschen PJ. Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. *J Int Soc Sports Nutr.* 2014;11:20.
- Umrechnung 7700 kcal/kg ist eine Vereinfachung; daher wird das Ziel adaptiv nachgeführt (s. u.).
  - Wishnofsky M. Caloric equivalents of gained or lost weight. *Am J Clin Nutr.* 1958;6(5):542–546.
  - Hall KD. What is the required energy deficit per unit weight loss? *Int J Obes.* 2008;32(3):573–576.

## Makros
- **Protein**: 1,8 g/kg (2,0 g/kg im Defizit). Nutzen flacht ab ca. 1,6 g/kg ab (95%-KI bis ~2,2 g/kg).
  - Morton RW, Murphy KT, McKellar SR, et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults. *Br J Sports Med.* 2018;52(6):376–384.
- **Fett**: mind. 25 % der Energie und mind. 0,6 g/kg. **Produktentscheidung** (übliche Untergrenzen für Hormon- und Vitaminversorgung) **[Quelle ergänzen]**.
- Bei BMI > 27 ohne Körperfettangabe wird Protein auf das Gewicht bei BMI 25 bezogen, um es nicht zu überschätzen. **Produktentscheidung**.
- **Kohlenhydrate**: Rest.
- **Ballaststoffe**: Orientierung 14 g/1000 kcal, mind. 25 g (DGE-Richtwert für Erwachsene: mind. 30 g/Tag) **[prüfen: aktueller DGE-Referenzwert]**.

## Gewichtstrend & adaptive Anpassung
- Trend: exponentiell gewichteter Mittelwert (α = 0,1), berücksichtigt Messlücken. **Produktentscheidung**.
- Anpassung nur bei ausreichenden Daten: Fenster 28 Tage, mind. 14 Tage Spanne, ≥80 % Tage mit Ernährungsprotokoll, ≥8 Wiegungen. Änderung max. 250 kcal pro Schritt, ab 100 kcal nur nach Bestätigung durch den Nutzer. **Produktentscheidung**.

## Nährwerte
- Fehlende Nährwerte bleiben `null`; Summen weisen Unvollständigkeit aus, statt 0 anzunehmen.
