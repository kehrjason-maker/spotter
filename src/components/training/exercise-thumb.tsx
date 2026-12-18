import { cn } from "@/lib/cn";
import { exerciseFigure, type FigureImplement, type FigureSegment } from "@/lib/domain/exercises/figure";
import images from "./exercise-images-v2.json";

const singleImages = new Map(Object.entries(images));

function exerciseImage(exercise: Exercise | undefined | null) {
  if (!exercise) return null;
  const name = singleImages.get(exercise.supersededBy ?? exercise.id);
  return name ? `/exercises/v2/${name}.webp` : null;
}
import type { Exercise } from "@/lib/domain/exercises/types";
import { POSES, type Pt } from "./exercise-figure-poses";

/**
 * Kleines Übungsbild: anatomisches 3D-Bild zur Übung (WebP), wenn es für die Übung eines gibt,
 * sonst das eigene Piktogramm des Bewegungsmusters als Inline-SVG. Trainierte Muskeln sind hervorgehoben.
 * Dekorativ (aria-hidden), weil der Übungsname immer daneben steht.
 */

const SIZES = {
  xs: "size-9 rounded-lg",
  sm: "size-11 rounded-xl p-px",
  lg: "size-24 rounded-2xl p-1.5",
} as const;

const pts = (p: readonly Pt[]) => p.map(([x, y]) => `${x},${y}`).join(" ");

function Implement({ kind, at, view, anchors }: { kind: Exclude<FigureImplement, null>; at: readonly Pt[]; view: "side" | "front"; anchors: readonly Pt[] }) {
  if (kind === "cable" || kind === "band") {
    return (
      <g strokeWidth={1.2} strokeDasharray={kind === "band" ? "2 1.6" : undefined}>
        {at.map(([x, y], i) => {
          const [ax, ay] = anchors[i] ?? anchors[0] ?? [44, 2];
          return <line key={i} x1={x} y1={y} x2={ax} y2={ay} />;
        })}
        {kind === "cable"
          ? anchors.slice(0, at.length).map(([ax, ay], i) => <circle key={`a${i}`} cx={ax} cy={ay} r={1.4} fill="currentColor" />)
          : null}
      </g>
    );
  }
  if (kind === "barbell") {
    if (view === "front" && at.length >= 2) {
      const [[x1, y1], [x2, y2]] = at;
      const l = Math.min(x1, x2) - 7;
      const r = Math.max(x1, x2) + 7;
      const y = (y1 + y2) / 2;
      return (
        <g>
          <line x1={l} y1={y} x2={r} y2={y} strokeWidth={1.6} />
          <line x1={l + 1.5} y1={y - 4} x2={l + 1.5} y2={y + 4} strokeWidth={2.6} />
          <line x1={r - 1.5} y1={y - 4} x2={r - 1.5} y2={y + 4} strokeWidth={2.6} />
        </g>
      );
    }
    const [x, y] = at[0];
    return (
      <g strokeWidth={1.6}>
        <circle cx={x} cy={y} r={4.6} className="fill-surface-2" />
        <circle cx={x} cy={y} r={1.1} fill="currentColor" />
      </g>
    );
  }
  if (kind === "kettlebell") {
    return (
      <g strokeWidth={1.5}>
        {at.map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y + 4.2} r={2.8} className="fill-surface-2" />
            <path d={`M${x - 1.6} ${y + 2}Q${x} ${y - 0.8} ${x + 1.6} ${y + 2}`} fill="none" />
          </g>
        ))}
      </g>
    );
  }
  // Kurzhantel: kurze Stange mit zwei Scheiben, quer zur Blickrichtung.
  return (
    <g>
      {at.map(([x, y], i) => (
        <g key={i}>
          <line x1={x - 3.2} y1={y} x2={x + 3.2} y2={y} strokeWidth={1.4} />
          <line x1={x - 3} y1={y - 2.1} x2={x - 3} y2={y + 2.1} strokeWidth={2.2} />
          <line x1={x + 3} y1={y - 2.1} x2={x + 3} y2={y + 2.1} strokeWidth={2.2} />
        </g>
      ))}
    </g>
  );
}

export function ExerciseFigureSvg({ exercise }: { exercise: Exercise | undefined | null }) {
  const fig = exerciseFigure(exercise);
  const pose = POSES[fig.pose];
  const on = new Set<FigureSegment>(fig.highlight);
  const tone = (s: FigureSegment) => (on.has(s) ? "text-text" : "text-muted");
  const implement = fig.implement && (!pose.allow || pose.allow.includes(fig.implement)) ? fig.implement : null;
  const hands = pose.arms.map((a) => a[2]);
  const holdAt = implement === "cable" || implement === "band" ? hands : (pose.holdAt ?? hands);
  // Hinterer Arm/hinteres Bein in der Seitenansicht etwas zurücknehmen.
  const back = (i: number) => (pose.view === "side" && i > 0 ? 0.6 : 1);
  return (
    <svg viewBox="0 0 48 48" className="size-full" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      <g className="text-muted" stroke="currentColor" opacity={0.5} strokeWidth={1.6}>
        {pose.props?.map((d) => <path key={d} d={d} />)}
        {pose.circles?.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />)}
      </g>
      {pose.arrows ? (
        <g className="text-muted" stroke="currentColor" strokeWidth={1.5}>
          {pose.arrows.map((d) => <path key={d} d={d} />)}
        </g>
      ) : null}
      <g strokeWidth={3.2}>
        {pose.legs.map((l, i) => (
          <g key={`l${i}`} opacity={back(i)}>
            <polyline points={pts([l[0], l[1]])} stroke="currentColor" className={tone("thigh")} />
            <polyline points={pts([l[1], l[2]])} stroke="currentColor" className={tone("shin")} />
          </g>
        ))}
        {pose.torso.map((t, i) => (
          <polyline key={`t${i}`} points={pts(t)} stroke="currentColor" className={tone("torso")} />
        ))}
        <circle cx={pose.head[0]} cy={pose.head[1]} r={3.6} fill="currentColor" stroke="none" className="text-muted" />
        {pose.arms.map((a, i) => (
          <g key={`a${i}`} opacity={back(i)}>
            <polyline points={pts([a[0], a[1]])} stroke="currentColor" className={tone("upper_arm")} />
            <polyline points={pts([a[1], a[2]])} stroke="currentColor" className={tone("forearm")} />
          </g>
        ))}
      </g>
      {implement ? (
        <g className="text-muted" stroke="currentColor">
          <Implement kind={implement} at={holdAt} view={pose.view} anchors={pose.anchors ?? (pose.view === "front" ? [[3, 3], [45, 3]] : [[45, 3]])} />
        </g>
      ) : null}
    </svg>
  );
}

export function ExerciseThumb({ exercise, size = "sm", className }: { exercise: Exercise | undefined | null; size?: keyof typeof SIZES; className?: string }) {
  const image = exerciseImage(exercise);
  return (
    <span className={cn("block shrink-0 overflow-hidden bg-surface-2", SIZES[size], image && "p-0", className)} aria-hidden>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- kleine statische WebP-Datei, next/image brächte hier nur Overhead
        <img src={image} alt="" width={192} height={192} loading="lazy" decoding="async" draggable={false} className="size-full object-contain" />
      ) : (
        <ExerciseFigureSvg exercise={exercise} />
      )}
    </span>
  );
}

/** Großes Übungsbild für die Detailseite; null, wenn es keins gibt. */
export function ExerciseImageLarge({ exercise, className }: { exercise: Exercise; className?: string }) {
  const image = exerciseImage(exercise);
  if (!image) return null;
  return (
    <figure className={cn("overflow-hidden rounded-card bg-surface", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- statische WebP-Datei mit festem Seitenverhältnis */}
      <img src={image} alt={`${exercise.nameDe}: trainierte Muskeln grün markiert`} decoding="async" className="mx-auto h-auto max-h-[22rem] w-full object-contain" />
      <figcaption className="px-3 pb-2.5 text-[12px] text-muted">Trainierte Muskeln in Grün</figcaption>
    </figure>
  );
}
