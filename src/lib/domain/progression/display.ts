import { formatDecimalDe } from "../../dates";

/**
 * Kurze, verständliche Zeile zur offenen Empfehlung einer Übung, z. B. für die Trainingsübersicht
 * vor dem Start: „↑ 82,5 kg × 8“, „= 80 kg · 10/10/9 Wdh.“, „↓ 72,5 kg × 9“.
 * Gibt null zurück, wenn es keine konkreten Zielwerte gibt (erste Einheit).
 */
export function recommendationHeadline(
  rec: { kind: string; targets: { weightKg: number | null; reps: number }[] } | null | undefined,
  mode: "load" | "assisted" | "time" = "load",
): { arrow: "up" | "same" | "down"; text: string; label: string } | null {
  if (!rec || !rec.targets.length || rec.kind === "first_session" || mode === "time") return null;
  const w = rec.targets[0].weightKg;
  const reps = rec.targets.map((t) => t.reps);
  const sameReps = reps.every((r) => r === reps[0]);
  const repText = sameReps ? `× ${reps[0]}` : `· ${reps.join("/")} Wdh.`;
  const weightText = w === null || w <= 0 ? (mode === "assisted" ? "ohne Unterstützung" : "Körpergewicht") : `${formatDecimalDe(w)} kg${mode === "assisted" ? " Hilfe" : ""}`;
  const text = `${weightText} ${repText}`;
  switch (rec.kind) {
    case "increase_weight":
      return { arrow: "up", text, label: mode === "assisted" ? "Weniger Unterstützung" : "Gewicht steigern" };
    case "reduce_weight":
      return { arrow: "down", text, label: mode === "assisted" ? "Mehr Unterstützung" : "Gewicht reduzieren" };
    case "increase_reps":
      return { arrow: "same", text, label: "Mehr Wiederholungen" };
    case "deload":
      return { arrow: "same", text, label: "Entlastung" };
    default:
      return { arrow: "same", text, label: "Gewicht halten" };
  }
}
