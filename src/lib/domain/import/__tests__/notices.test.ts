import { describe, expect, it } from "vitest";
import { importNotices } from "../notices";

describe("Hinweise in der Importvorschau", () => {
  it("trennt Fehler, Gesundheit, Ausstattung und Sonstiges, ohne Doppelte", () => {
    const n = importNotices([
      { severity: "error", code: "duplicate_exercise", message: "Latziehen kommt in PULL doppelt vor." },
      { severity: "warning", code: "limitation_conflict", message: "Beinstrecker belastet Knie, wofür eine Einschränkung angegeben ist." },
      { severity: "warning", code: "limitation_conflict", message: "Beinstrecker belastet Knie, wofür eine Einschränkung angegeben ist." },
      { severity: "warning", code: "excluded_exercise", message: "Rumänisches Kreuzheben wurde ausgeschlossen, ist aber im Plan." },
      { severity: "warning", code: "missing_equipment", message: "Latziehen benötigt Kabelzug (laut deinen Angaben zur Ausstattung nicht vorhanden)." },
      { severity: "warning", code: "muscle_untrained", message: "Waden wird in diesem Plan nicht trainiert." },
    ]);
    expect(n.errors).toEqual(["Latziehen kommt in PULL doppelt vor."]);
    expect(n.health).toHaveLength(2);
    expect(n.equipment).toHaveLength(1);
    expect(n.other).toEqual(["Waden wird in diesem Plan nicht trainiert."]);
  });
});
