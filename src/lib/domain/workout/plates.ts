/**
 * Scheibenrechner: welche Hantelscheiben pro Seite auf die Stange gehören.
 *
 * Gerechnet wird in ganzen Vierteln eines Kilogramms (alle üblichen Scheiben sind Vielfache von 0,25 kg),
 * damit keine Rundungsfehler entstehen. Gesucht wird die Beladung mit den wenigsten Scheiben;
 * bei Gleichstand gewinnen größere Scheiben. Die Anzahl je Scheibengröße gilt als unbegrenzt.
 */

/** Alle Scheibengrößen, die der Rechner kennt (kg, absteigend). */
export const PLATE_SIZES_KG = [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5] as const;
/** Übliche Ausstattung im Studio (Hantelscheiben mit 50 mm Bohrung). */
export const DEFAULT_PLATES_KG: number[] = [25, 20, 15, 10, 5, 2.5, 1.25];
/** Wählbare Stangengewichte (kg). */
export const BAR_WEIGHTS_KG = [20, 15, 10, 7.5] as const;

export type PlateStatus = "exact" | "approx" | "bar_only" | "below_bar" | "no_plates";

export interface PlateResult {
  targetKg: number;
  barKg: number;
  status: PlateStatus;
  /** Scheiben pro Seite (absteigend) für das erreichte Gewicht. */
  perSide: number[];
  /** Erreichtes Gesamtgewicht (bei „approx“ das nächste darunter). */
  loadedKg: number;
  /** Nächstes machbares Gesamtgewicht darunter bzw. darüber, wenn das Ziel nicht genau geht. */
  lowerKg: number | null;
  upperKg: number | null;
}

const U = 4; // Einheiten pro kg
const toUnits = (kg: number) => Math.round(kg * U);
const toKg = (units: number) => units / U;

/** Minimale Scheibenanzahl je Seitenlast (Einheiten) bis `max`; `pick[u]` = zuletzt gelegte Scheibe. */
function solve(max: number, plates: number[]) {
  const cost = new Array<number>(max + 1).fill(Number.POSITIVE_INFINITY);
  const pick = new Array<number>(max + 1).fill(0);
  cost[0] = 0;
  for (let u = 1; u <= max; u++) {
    for (const p of plates) {
      if (p > u || cost[u - p] === Number.POSITIVE_INFINITY) continue;
      // absteigend sortiert: bei Gleichstand bleibt die größere Scheibe
      if (cost[u - p] + 1 < cost[u]) {
        cost[u] = cost[u - p] + 1;
        pick[u] = p;
      }
    }
  }
  return { cost, pick };
}

function rebuild(u: number, pick: number[]): number[] {
  const out: number[] = [];
  while (u > 0) {
    out.push(toKg(pick[u]));
    u -= pick[u];
  }
  return out.sort((a, b) => b - a);
}

export function plateBreakdown(targetKg: number, barKg: number, availableKg: readonly number[]): PlateResult {
  const base = { targetKg, barKg, perSide: [] as number[], loadedKg: barKg, lowerKg: null, upperKg: null };
  const target = toUnits(targetKg);
  const bar = toUnits(barKg);
  if (target < bar) return { ...base, status: "below_bar", upperKg: barKg };
  if (target === bar) return { ...base, status: "bar_only" };
  const plates = [...new Set(availableKg.map(toUnits).filter((p) => p > 0))].sort((a, b) => b - a);
  if (!plates.length) return { ...base, status: "no_plates" };

  const side = (target - bar) / 2; // kann halbe Einheiten haben → dann nie genau
  const low = Math.floor(side);
  const high = Math.ceil(side) + plates[0];
  const { cost, pick } = solve(high, plates);
  const reachable = (u: number) => cost[u] !== Number.POSITIVE_INFINITY;

  if (Number.isInteger(side) && reachable(side)) {
    return { ...base, status: "exact", perSide: rebuild(side, pick), loadedKg: toKg(bar + 2 * side) };
  }
  let below = low;
  while (below > 0 && !reachable(below)) below--;
  let above = Math.ceil(side);
  while (above <= high && !reachable(above)) above++;
  return {
    ...base,
    status: "approx",
    perSide: rebuild(below, pick),
    loadedKg: toKg(bar + 2 * below),
    lowerKg: toKg(bar + 2 * below),
    upperKg: above <= high ? toKg(bar + 2 * above) : null,
  };
}

/** Stange für eine Übung: Langhantel oder SZ-Stange; Körpergewichtsübungen an der Stange zählen nicht. */
export function barTypeOf(ex: { equipment: readonly string[]; nameDe: string } | undefined, mode: "load" | "assisted" | "time"): "barbell" | "ez_bar" | null {
  if (!ex || mode !== "load" || /Körpergewicht/i.test(ex.nameDe)) return null;
  if (ex.equipment.includes("ez_bar")) return "ez_bar";
  if (ex.equipment.includes("barbell")) return "barbell";
  return null;
}
