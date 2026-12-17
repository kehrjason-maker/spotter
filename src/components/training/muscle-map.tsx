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
      <image href="/anatomy/overview.webp?v=2" width="627" height="627" />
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

export function MuscleMap({
  levels,
  className,
  legend = [],
  compact = false,
}: {
  levels: Map<Muscle, MuscleLevel>;
  className?: string;
  compact?: boolean;
  legend?: { muscle: Muscle; sets: number; level: MuscleLevel }[];
}) {
  const muscles = (level: MuscleLevel) =>
    [...levels].filter(([, value]) => value === level).map(([m]) => MUSCLE_LABELS_DE[m]).join(", ") || "keine";
  const summary = levels.size
    ? `Beanspruchte Muskeln. Hauptsächlich: ${muscles("primary")}. Mitbeansprucht: ${muscles("secondary")}.`
    : "Noch keine Übungen, daher keine beanspruchten Muskeln.";
  const shown = legend.slice(0, compact ? 4 : 7);
  const max = Math.max(1, ...legend.map(m => m.sets));
  return (
    <div className={cn("rounded-card bg-surface p-3", className)}>
      {!compact && shown.length > 0 && (
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="text-sm font-semibold">Muskelbelastung</h3>
          <span className="text-xs text-muted">Sätze</span>
        </div>
      )}
      <div className="flex items-center gap-3">
        <div role="img" aria-label={summary} className={cn("shrink-0", compact ? "w-[34%] max-w-28" : "w-[42%] max-w-48")}>
          <Anatomy levels={levels} />
        </div>
        {shown.length > 0 && (
          <ul className={cn("min-w-0 flex-1 text-[13px]", compact ? "space-y-1" : "space-y-2")} aria-label="Sätze je Muskel">
            {shown.map(({ muscle, sets, level }) => (
              <li key={muscle}>
                <div className="flex items-baseline justify-between gap-1 leading-tight">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{MUSCLE_LABELS_DE[muscle]}</span>
                  <span className="font-semibold tabular-nums">{String(sets).replace(".", ",")}</span>
                </div>
                <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-muted/15">
                  <div className={cn("h-full rounded-full", level === "primary" ? "bg-primary" : "bg-primary/45")} style={{ width: `${100 * sets / max}%` }} />
                </div>
              </li>
            ))}
            {legend.length > shown.length && <li className="text-xs text-muted">+{legend.length - shown.length} weitere</li>}
          </ul>
        )}
      </div>
      {!compact && legend.some(m => m.level === "secondary" || !Number.isInteger(m.sets)) && (
        <p className="mt-3 text-xs text-muted">Hilfsmuskeln zählen mit einem halben Satz.</p>
      )}
    </div>
  );
}
