import { describe, expect, it } from "vitest";
import { standAge } from "./tab-cache";

const T = Date.parse("2026-12-08T12:00:00.000Z");

describe("standAge", () => {
  it("nimmt das Serveralter, wenn der Stand vorgeladen und erst später angezeigt wurde", () => {
    // Um 11:56 vorgeladen, um 12:00 erstmals gezeigt: 4 Minuten alt, nicht 0.
    expect(standAge("2026-12-08T11:56:00.000Z", T, T)).toBe(240_000);
  });

  it("nimmt die lokale Anzeigedauer, wenn sie größer ist", () => {
    expect(standAge("2026-12-08T11:59:59.000Z", T - 90_000, T)).toBe(90_000);
  });

  it("ignoriert eine vorgehende Geräteuhr (Serverzeit liegt in der Zukunft)", () => {
    expect(standAge("2026-12-08T12:10:00.000Z", T - 1_000, T)).toBe(1_000);
  });

  it("ignoriert eine stark nachgehende Geräteuhr (mehr als 6 Stunden Unterschied)", () => {
    expect(standAge("2026-12-07T12:00:00.000Z", T - 2_000, T)).toBe(2_000);
  });

  it("verträgt ungültige Zeitstempel", () => {
    expect(standAge("kaputt", T - 3_000, T)).toBe(3_000);
  });

  it("toleriert kleine Uhrabweichungen bis 5 Sekunden", () => {
    expect(standAge("2026-12-08T12:00:03.000Z", T, T)).toBe(0);
  });
});
