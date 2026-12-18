import { describe, expect, it } from "vitest";
import { bundleIssues } from "../issues";

const untrained = (m: string) => ({ severity: "warning", code: "muscle_untrained", message: `${m} wird in diesem Plan nicht trainiert.` });

describe("bundleIssues", () => {
  it("fasst nicht trainierte Muskeln zu einem Hinweis zusammen, anderes bleibt unverändert", () => {
    const err = { severity: "error", code: "empty_day", message: "Tag 2 enthält keine Übungen.", dayIndex: 1 };
    const time = { severity: "warning", code: "over_time_budget", message: "Push dauert geschätzt 80 Minuten." };
    const out = bundleIssues([err, untrained("Bizeps"), time, untrained("Waden"), untrained("Seitliche Schulter")]);
    expect(out).toEqual([
      err,
      { severity: "warning", code: "muscle_untrained", message: "Nicht trainiert: Bizeps, Waden und Seitliche Schulter." },
      time,
    ]);
  });

  it("ein einzelner Hinweis bleibt im Originalwortlaut", () => {
    expect(bundleIssues([untrained("Waden")])).toEqual([untrained("Waden")]);
    expect(bundleIssues([])).toEqual([]);
  });

  it("unbekannter Wortlaut wird nicht verschluckt", () => {
    const odd = { severity: "warning", code: "muscle_untrained", message: "Etwas anderes." };
    expect(bundleIssues([odd, untrained("Waden")])).toEqual([odd, untrained("Waden")]);
  });
});
