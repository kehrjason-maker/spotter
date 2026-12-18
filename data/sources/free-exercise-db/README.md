# Free Exercise DB (gemeinfrei)

- Quelle: https://github.com/yuhonas/free-exercise-db (`dist/exercises.json`, abgerufen 2026-12-07)
- Ursprung: https://github.com/wrkout/exercises.json
- Lizenz: The Unlicense (Public Domain), siehe `LICENSE.md`. Nutzung, Änderung und kommerzielle Verwendung ohne Bedingungen erlaubt.
- Hier gespeichert: gekürzte Fassung (ohne Bildpfade). Die Fotos der Free Exercise DB werden bewusst **nicht** verwendet:
  Der Datensatz stammt aus einer älteren Sammlung (wrkout/exercises.json), für die Fotos ist kein Urheber nachgewiesen. Übungsbilder sind stattdessen eigene Piktogramme (`src/lib/domain/exercises/figure.ts`,
  `src/components/training/exercise-figure-poses.ts`).

Deutsche Namen stammen aus `data/exercises/fedb-de-*.txt` (eigene Übersetzung). Bewegungsmuster, Ausstattung und
Muskel-Zuordnung werden in `scripts/exercises/build-library.mts` regelbasiert abgeleitet. Die Anleitungen bleiben
englisch im Original, bis eine geprüfte deutsche Fassung vorliegt.
