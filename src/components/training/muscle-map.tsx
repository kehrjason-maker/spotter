import { cn } from "@/lib/cn";
import type { MuscleLevel } from "@/lib/domain/training/muscle-map";
import { MUSCLE_LABELS_DE, type Muscle } from "@/lib/domain/muscles";

/**
 * Anatomische Muskelübersicht von vorne und hinten (eigene, stilisierte Zeichnung, Inline-SVG,
 * keine Bilddatei). Hauptmuskeln in Spotter-Grün, mitbeanspruchte Muskeln heller, übrige grau.
 * Linke Bildhälfte wird gespiegelt, damit beide Körperseiten exakt gleich sind.
 */

type Region = { muscle: Muscle; d: string; mirror?: boolean };

// viewBox 0 0 100 210, Körpermitte x = 50. Pfade beschreiben die rechte Bildhälfte (x < 50) und werden gespiegelt.
const SILHOUETTE_HALF = [
  // Kopf und Hals
  "M50 4 C43.5 4 41 9 41 15 C41 21 44 26 46 27 L46 31 L50 31 Z",
  // Rumpf
  "M46 31 L38 33 C32 34 28.5 37 28 42 L30 58 C31 70 33 82 34.5 96 L50 99 L50 31 Z",
  // Arm
  "M28 42 C24.5 45 24 52 24.5 58 C23.5 66 23.2 72 23.5 76 C21.5 85 21 93 21.5 101 L20.5 110 C21 113 25 113 26 110 L27 101 C29.5 92 31.5 84 32 76 C33 68 33.5 60 32.5 52 Z",
  // Bein
  "M34.5 96 C33 112 33.5 126 35.5 142 C34 156 34.5 172 37 191 L36 199 C36 202 44 202 44.5 199 L44 191 C46 172 46.5 158 45.5 146 C48 128 49.5 112 49.5 101 L50 99 Z",
];

const FRONT: Region[] = [
  { muscle: "front_delts", d: "M38.5 34.5 C33.5 35 29.5 37.5 29 42.5 L30.5 49 C33 45 36.5 42.5 40.5 41.5 Z", mirror: true },
  { muscle: "side_delts", d: "M29 42.5 C26 44.5 25.2 49 25.6 54 L30.5 49 Z", mirror: true },
  { muscle: "chest", d: "M41 36 C45 35.3 48 35.5 49.3 36.5 L49.3 55.5 C44.5 57.5 39.5 56.5 36 53 C34.5 48.5 36.5 43.5 41 41 Z", mirror: true },
  { muscle: "biceps", d: "M25.8 55.5 C25 61 24.8 67 25.3 72.5 L31 72.5 C32 66 32.2 59 31.2 52.5 Z", mirror: true },
  { muscle: "forearms", d: "M24.6 76 C22.8 84 22.3 92 22.8 99.5 L26.2 99.5 C28.6 92 30.5 84 31.3 76 Z", mirror: true },
  { muscle: "abs", d: "M43.8 58.5 L49.3 58.2 L49.3 93 L45 92.5 C43.6 81 43.2 69 43.8 58.5 Z", mirror: true },
  { muscle: "abs", d: "M36.5 56.5 L42.6 58.4 C42 70 42.4 81 43.8 92.2 L37.5 89 C36 78 35.5 66 36.5 56.5 Z", mirror: true },
  { muscle: "quads", d: "M36 99.5 C34.6 114 35 127 37.5 141 L45.4 141 C47 128 47.6 115 46.6 103 C43 101 39 100.2 36 99.5 Z", mirror: true },
  { muscle: "adductors", d: "M47.6 103 C48.5 113 48 124 46.6 134 L49.3 131 L49.3 102.5 Z", mirror: true },
  { muscle: "calves", d: "M36.6 151 C35.7 162 36.3 173 38.2 184 L41.4 184 C41 172 40.6 161 41 150.5 Z", mirror: true },
];

const BACK: Region[] = [
  { muscle: "upper_back", d: "M44.5 31.5 C46.5 31 48.5 31 50 31 L50 60 C46.5 54 42.5 46 38.5 38 C40 35 42 32.5 44.5 31.5 Z", mirror: true },
  { muscle: "rear_delts", d: "M38 35 C33.5 35.4 29.6 37.6 29 42.5 L30.4 48.6 C33.2 46.5 36.2 44.6 39.5 43 Z", mirror: true },
  { muscle: "side_delts", d: "M29 42.5 C26 44.5 25.2 49 25.6 54 L30.4 48.6 Z", mirror: true },
  { muscle: "triceps", d: "M25.8 55.5 C25 61 24.8 67 25.3 72.5 L31 72.5 C32 66 32.2 59 31.2 52.5 Z", mirror: true },
  { muscle: "forearms", d: "M24.6 76 C22.8 84 22.3 92 22.8 99.5 L26.2 99.5 C28.6 92 30.5 84 31.3 76 Z", mirror: true },
  { muscle: "lats", d: "M39.5 44.5 C43 52 46.5 58 49.3 62.5 L49.3 79 C44 77.5 39.5 74 37 68 C35.8 60 36.8 51 39.5 44.5 Z", mirror: true },
  { muscle: "lower_back", d: "M43.5 80 L49.3 81 L49.3 95.5 L42.6 94 C42.4 89 42.6 84.5 43.5 80 Z", mirror: true },
  { muscle: "glutes", d: "M35.6 97 C40 95 45 95.4 49.3 97.5 L49.3 113.5 C44 116.5 38.5 115.5 35.2 111 C34.8 106.5 35 101.5 35.6 97 Z", mirror: true },
  { muscle: "hamstrings", d: "M35.4 115 C34.8 125 35.6 134 37.6 143 L45 143 C46.8 134 47.6 124 47.2 116.5 C43 117.6 39 117.2 35.4 115 Z", mirror: true },
  { muscle: "calves", d: "M36.2 150 C34.6 158 35.2 167 37.6 178 L43 178 C45 168 45.6 158 44.6 150 C41.8 148.6 39 148.6 36.2 150 Z", mirror: true },
];

const flip = "matrix(-1 0 0 1 100 0)";

function Body({ regions, levels }: { regions: Region[]; levels: Map<Muscle, MuscleLevel> }) {
  const tone = (m: Muscle) => {
    const l = levels.get(m);
    return l === "primary" ? "fill-primary" : l === "secondary" ? "fill-primary/35" : "fill-muted/25";
  };
  const draw = (r: Region, i: number) => (
    <g key={i}>
      <path d={r.d} className={tone(r.muscle)} />
      {r.mirror !== false ? <path d={r.d} transform={flip} className={tone(r.muscle)} /> : null}
    </g>
  );
  return (
    <g>
      <g className="fill-surface-2 stroke-border" strokeWidth={0.6}>
        {SILHOUETTE_HALF.map((d) => (
          <g key={d}>
            <path d={d} />
            <path d={d} transform={flip} />
          </g>
        ))}
      </g>
      <g className="stroke-bg" strokeWidth={0.9} strokeLinejoin="round">
        {regions.map(draw)}
      </g>
    </g>
  );
}

// Zusätzliche Zielregionen nur für das Bild, ohne Einfluss auf das Trainingsvolumen.
export type ExtraRegion = "neck" | "hip" | "thoracic";

export function AnatomyThumbnail({ levels, extra }: { levels: Map<Muscle, MuscleLevel>; extra?: ExtraRegion }) {
  return (
    <svg viewBox="0 0 200 210" className="size-full" aria-hidden focusable="false">
      <g transform="translate(-18 0) scale(1.36 1)">
        <Body regions={FRONT} levels={levels} />
        {extra === "hip" && <path className="fill-primary" d="M35 88L47 96L44 107L35 98Z M65 88L53 96L56 107L65 98Z" />}
      </g>
      <g transform="translate(82 0) scale(1.36 1)">
        <Body regions={BACK} levels={levels} />
        {extra === "neck" && <path className="fill-primary" d="M46 25H54L55 31L62 35L50 40L38 35L45 31Z" />}
        {extra === "thoracic" && <path className="fill-primary" d="M46 35H54L53 72H47Z" />}
      </g>
    </svg>
  );
}

function Figure({ regions, levels, label }: { regions: Region[]; levels: Map<Muscle, MuscleLevel>; label: string }) {
  return (
    <figure className="flex flex-col items-center">
      <svg viewBox="0 0 100 210" className="h-auto w-full max-w-[5.5rem]" aria-hidden focusable="false">
        <Body regions={regions} levels={levels} />
      </svg>
      <figcaption className="mt-0.5 text-[11px] text-muted">{label}</figcaption>
    </figure>
  );
}

/** Legende: so viele Muskeln, der Rest als „+N weitere“ (vollständig im Bildtext für Screenreader). */
const LEGEND_MAX = 7;
const LEGEND_MAX_COMPACT = 4;

export function MuscleMap({
  levels,
  className,
  legend,
  compact = false,
}: {
  levels: Map<Muscle, MuscleLevel>;
  className?: string;
  /** Kleinere Darstellung (Planeditor): schmalere Figuren, kürzere Liste. */
  compact?: boolean;
  /** Muskeln mit Satzzahl für die Liste daneben (bereits sortiert). */
  legend?: { muscle: Muscle; sets: number; level: MuscleLevel }[];
}) {
  const primary = [...levels].filter(([, l]) => l === "primary").map(([m]) => MUSCLE_LABELS_DE[m]);
  const secondary = [...levels].filter(([, l]) => l === "secondary").map(([m]) => MUSCLE_LABELS_DE[m]);
  const summary = levels.size
    ? `Beanspruchte Muskeln. Hauptsächlich: ${primary.join(", ") || "keine"}. Mitbeansprucht: ${secondary.join(", ") || "keine"}.`
    : "Noch keine Übungen, daher keine beanspruchten Muskeln.";
  const shown = legend?.slice(0, compact ? LEGEND_MAX_COMPACT : LEGEND_MAX) ?? [];
  const more = (legend?.length ?? 0) - shown.length;
  return (
    <div className={cn("flex items-center gap-3 rounded-card bg-surface p-3", className)} role="img" aria-label={summary}>
      <div className={cn("grid shrink-0 grid-cols-2 gap-1", compact ? "w-[7rem]" : "w-[10.5rem]")}>
        <Figure regions={FRONT} levels={levels} label="Vorne" />
        <Figure regions={BACK} levels={levels} label="Hinten" />
      </div>
      {shown.length ? (
        <ul className="min-w-0 flex-1 space-y-1 text-[13px]" aria-hidden>
          {shown.map((m) => (
            <li key={m.muscle} className="flex items-center gap-1.5">
              <span className={cn("size-2 shrink-0 rounded-full", m.level === "primary" ? "bg-primary" : "bg-primary/35")} />
              <span className={cn("min-w-0 flex-1 truncate", m.level === "primary" ? "text-text" : "text-muted")}>{MUSCLE_LABELS_DE[m.muscle]}</span>
              <span className="shrink-0 text-muted tabular">{Number.isInteger(m.sets) ? m.sets : m.sets.toFixed(1).replace(".", ",")}</span>
            </li>
          ))}
          {more > 0 ? <li className="text-[12px] text-muted">+{more} weitere</li> : null}
          {compact ? null : <li className="pt-1 text-[11px] leading-tight text-muted">Sätze je Muskel, Hilfsmuskel halb</li>}
        </ul>
      ) : null}
    </div>
  );
}
