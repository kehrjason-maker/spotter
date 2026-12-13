import { describe, expect, it } from "vitest";
import { hourInZone, startOfDayInZone, tabDate, todayInZone } from "../dates";

describe("startOfDayInZone", () => {
  it("Mitternacht in Berlin im Winter und Sommer", () => {
    expect(startOfDayInZone("2026-12-07", "Europe/Berlin")).toBe("2026-12-06T23:00:00.000Z");
    expect(startOfDayInZone("2026-07-06", "Europe/Berlin")).toBe("2026-07-05T22:00:00.000Z");
  });
  it("Tage mit Zeitumstellung", () => {
    expect(startOfDayInZone("2026-03-29", "Europe/Berlin")).toBe("2026-03-28T23:00:00.000Z");
    expect(startOfDayInZone("2026-10-25", "Europe/Berlin")).toBe("2026-10-24T22:00:00.000Z");
  });
  it("UTC und westliche Zeitzonen", () => {
    expect(startOfDayInZone("2026-12-07", "UTC")).toBe("2026-12-07T00:00:00.000Z");
    expect(startOfDayInZone("2026-12-07", "America/New_York")).toBe("2026-12-07T05:00:00.000Z");
  });
  it("Training um 0:30 Uhr Montag liegt nach dem Wochenbeginn", () => {
    const start = startOfDayInZone("2026-12-07", "Europe/Berlin");
    const training = "2026-12-06T23:30:00.000Z";
    expect(training >= start).toBe(true);
    expect(todayInZone("Europe/Berlin", new Date(training))).toBe("2026-12-07");
  });
});

it("liest die Stunde ohne den deutschen Zusatz Uhr", () => {
  expect(hourInZone("Europe/Berlin", new Date("2026-12-13T09:33Z"))).toBe(10);
  expect(hourInZone("Europe/Berlin", new Date("2026-07-12T22:00Z"))).toBe(0);
  expect(hourInZone("America/New_York", new Date("2026-12-13T23:00Z"))).toBe(18);
});

it("Datumszeile der Tabs: Wochentag und Datum ohne Jahr, unabhängig von der Server-Zeitzone", () => {
  expect(tabDate("2026-12-13")).toBe("Sonntag, 13. Dezember");
  expect(tabDate("2027-01-01")).toBe("Freitag, 1. Januar");
});
