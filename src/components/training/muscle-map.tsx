import { cn } from "@/lib/cn";
import type { MuscleLevel } from "@/lib/domain/training/muscle-map";
import { MUSCLE_LABELS_DE, type Muscle } from "@/lib/domain/muscles";

// Coordinates follow the neutral anatomical artwork (627 × 627).
// Each path covers the left half, mirrored around the relevant spine.
const regions: Record<Muscle, [number, string][]> = {
  chest: [[192, "M189 124 Q188 113 174 114 Q147 118 134 147 Q139 175 165 170 Q188 166 190 157Z"]],
  front_delts: [[192, "M161 112 Q124 106 115 131 L121 160 Q136 132 161 112Z"]],
  side_delts: [
    [192, "M121 119 Q97 135 105 170 L120 158 L115 131Z"],
    [410, "M340 119 Q317 133 323 166 L337 152 L333 132Z"],
  ],
  biceps: [[192, "M132 155 Q106 169 111 209 L119 223 Q140 210 135 166Z"]],
  abs: [[192, "M190 169 Q176 168 165 178 L168 225 L180 261 L191 262Z M163 183 L142 168 Q146 209 149 241 L172 256Z"]],
  quads: [[192, "M124 358 Q120 387 133 409 L142 404 Q145 419 157 425 Q168 426 173 401 L180 365Z"]],
  adductors: [[192, "M182 365 L173 408 Q182 392 189 365Z"]],
  upper_back: [[410, "M389 82 Q383 98 356 108 L383 124 Q389 159 409 191 L409 69Z"]],
  rear_delts: [[410, "M381 121 Q351 100 334 129 L337 152 Q353 136 381 121Z"]],
  lats: [[410, "M353 156 Q360 203 381 223 L406 193 Q390 167 373 166Z"]],
  lower_back: [[410, "M408 195 L382 225 L394 254 L409 254Z"]],
  triceps: [[410, "M346 148 Q311 165 322 203 L330 194 L338 218 Q361 192 346 148Z"]],
  forearms: [
    [192, "M102 207 Q83 224 84 258 L82 295 L98 299 Q126 251 126 222 L112 230Z"],
    [410, "M322 209 Q304 227 310 266 L309 297 L324 300 Q347 248 346 220 L334 229Z"],
  ],
  glutes: [[410, "M408 276 Q348 262 348 318 Q356 350 406 339Z"]],
  hamstrings: [[410, "M345 361 Q346 390 360 425 L372 409 L384 437 Q399 401 404 366Z"]],
  calves: [[410, "M357 439 Q332 470 347 505 Q362 512 368 488 Q377 516 389 505 Q395 480 384 450 L374 478Z"]],
};

function Anatomy({ levels }: { levels: Map<Muscle, MuscleLevel> }) {
  return (
    <svg viewBox="67 0 465 627" className="isolate h-auto w-full" aria-hidden="true">
      <image href="/exercises/v2/overview.webp" width="627" height="627" />
      {Array.from(levels, ([muscle, level]) => (
        <g key={muscle} fill="#8eed19" opacity={level === "primary" ? 0.86 : 0.4} style={{ mixBlendMode: "hard-light" }}>
          {regions[muscle].map(([axis, d]) => (
            <g key={axis}>
              <path d={d} />
              <path d={d} transform={`translate(${axis * 2} 0) scale(-1 1)`} />
            </g>
          ))}
        </g>
      ))}
    </svg>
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
      <div className={cn("shrink-0", compact ? "w-[7rem]" : "w-[10.5rem]")}>
        <Anatomy levels={levels} />
        <div className="mt-0.5 grid grid-cols-2 text-center text-[11px] text-muted">
          <span>Vorne</span><span>Hinten</span>
        </div>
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
