import { describe, expect, it } from "vitest";
import { areaFromPath, feedbackInputSchema, isOwnScreenshotPath, techInfoSchema } from "../feedback";

const base = { category: "bug", message: "Satz nicht gespeichert", details: "", area: null, page: "/workout", techInfo: null, screenshotPath: null };

describe("feedbackInputSchema", () => {
  it("akzeptiert eine kurze Meldung und macht leere Details zu null", () => {
    const r = feedbackInputSchema.parse(base);
    expect(r.details).toBeNull();
  });
  it("lehnt zu kurze oder zu lange Kurzbeschreibungen ab", () => {
    expect(feedbackInputSchema.safeParse({ ...base, message: "ab" }).success).toBe(false);
    expect(feedbackInputSchema.safeParse({ ...base, message: "x".repeat(201) }).success).toBe(false);
  });
  it("kennt nur festgelegte Kategorien und Bereiche", () => {
    expect(feedbackInputSchema.safeParse({ ...base, category: "spam" }).success).toBe(false);
    expect(feedbackInputSchema.safeParse({ ...base, area: "admin" }).success).toBe(false);
  });
});

describe("techInfoSchema", () => {
  const info = { agent: "iOS Safari", viewport: "390x844", screen: "390x844", pixelRatio: 3, standalone: true, online: true, language: "de-DE", timezone: "Europe/Berlin", serviceWorker: true, colorScheme: "dark" };
  it("erlaubt nur die festgelegten technischen Angaben", () => {
    expect(techInfoSchema.safeParse(info).success).toBe(true);
    expect(techInfoSchema.safeParse({ ...info, weightKg: 80 }).success).toBe(false);
  });
});

describe("areaFromPath", () => {
  it("ordnet Pfade dem App-Bereich zu", () => {
    expect(areaFromPath("/workout")).toBe("workout");
    expect(areaFromPath("/training/plans/abc")).toBe("plans");
    expect(areaFromPath("/training")).toBe("training");
    expect(areaFromPath("/nutrition?tag=2026-12-01")).toBe("nutrition");
    expect(areaFromPath("/signup")).toBe("signup");
    expect(areaFromPath("/unbekannt")).toBeNull();
    expect(areaFromPath(null)).toBeNull();
  });
});

describe("isOwnScreenshotPath", () => {
  const uid = "11111111-2222-3333-4444-555555555555";
  it("erlaubt nur Dateien im eigenen Ordner", () => {
    expect(isOwnScreenshotPath(`${uid}/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg`, uid)).toBe(true);
    expect(isOwnScreenshotPath(`99999999-2222-3333-4444-555555555555/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg`, uid)).toBe(false);
    expect(isOwnScreenshotPath(`${uid}/../x.jpg`, uid)).toBe(false);
  });
});
