# Design-System

Quelle der Wahrheit: `src/app/globals.css` (Tokens) und `src/components/ui/*` (Bausteine). Markenwerte: `src/config/brand.ts`.

## Prinzipien
- Mobil zuerst, Daumenzone: primäre Aktionen unten, Tab-Leiste mit 4 Bereichen (Heute, Training, Ernährung, Fortschritt), Desktop mit Seitenleiste.
- Ruhig und klar: dunkles Anthrazit, ein Akzentgrün, keine dekorativen Effekte. Zahlen in `tabular-nums`.
- Jede Empfehlung zeigt ihre Begründung. Unbekannte Werte werden als „–"/„unbekannt" gezeigt, nie als 0.
- Barrierefreiheit: Touch-Ziele ≥ 44 px, sichtbarer Fokus (`--focus`), echte Rollen (radiogroup, checkbox), Kontrast WCAG AA.

## Farben (Dark / Light)
| Token | Dark | Light | Verwendung |
|---|---|---|---|
| `--bg` | #121412 | #f6f7f6 | Hintergrund |
| `--surface` | #1d211e | #ffffff | Karten |
| `--surface-2` | #252a26 | #eef1ee | Eingaben, Hover |
| `--border` | #2f3530 | #dfe4df | Linien |
| `--text` | #f5f5f5 | #121412 | Text |
| `--text-muted` | #9ca3af | #5b6470 | Sekundärtext |
| `--primary` | #65c96b | #26772d | Akzent, primäre Aktion |
| `--danger` | #f87171 | #c62828 | Fehler, Löschen |
| `--warning` | #fbbf24 | #92580a | Warnhinweise |

Kontrast (WCAG 2.x, geprüft 2026-12-07): jede Textfarbe erreicht auf `--bg`, `--surface`, `--surface-2` und der eigenen `*-soft`-Fläche mindestens 4,5:1, Text auf `--primary` (Knopf) ebenfalls. Knappster Wert: Light `--warning` auf `--surface-2` 5,1:1, Dark `--danger` auf `--danger-soft` 4,8:1. Vorher lagen Light `--primary` (3,6–4,1:1) und `--warning` auf `--surface-2` (4,3:1) darunter.

Theme: `data-theme="system|dark|light"` auf `<html>`, gesetzt vor dem ersten Paint.

## Typografie & Abstände
Geist (Sans) und Geist Mono. Seitentitel 26 px semibold, Abschnittstitel 13 px uppercase muted, Fließtext 15 px, Hilfstext 12–13 px; kleinste Schrift 12 px (Ausnahmen: Tab-Leiste 11 px mit Symbol, Spaltenköpfe im Trainingsmodus 11 px Großbuchstaben). Radius `--radius` 14 px. Seitenrand 16 px mobil, 32 px Desktop.

## Bausteine
`Button`/`ButtonLink` (primary, secondary, ghost, danger; md/lg), `Card`, `SectionTitle`, `Field`/`Input` (Label, Hinweis, Fehler), `ChoiceList` (große Auswahlkarten), `ChipGroup`, `Segmented`, `Progress`, `Notice` (info/success/warning/danger), `PageHeader`, `PageSkeleton`, `Wordmark`/`Logo`.

## Icons & Marke
lucide-react, Strichstärke 1.9 (aktiv 2.4). App-Icons aus `brand/*.svg` via `pnpm icons` (inkl. maskable und Apple-Touch-Icon).
