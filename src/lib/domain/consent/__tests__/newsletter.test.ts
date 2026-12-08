import { describe, expect, it } from "vitest";
import { NEWSLETTER_CONSENT_TEXT, NEWSLETTER_CONSENT_VERSION, newsletterState, optedIn } from "../newsletter";

describe("Newsletter-Einwilligung", () => {
  it("ohne Zeile nicht angemeldet", () => {
    expect(newsletterState(null)).toEqual({ subscribed: false, since: null, version: null });
  });

  it("jüngste Zeile entscheidet, Widerruf beendet die Anmeldung", () => {
    expect(newsletterState({ granted: true, version: "v1", created_at: "2026-12-08T10:00:00Z" })).toEqual({ subscribed: true, since: "2026-12-08T10:00:00Z", version: "v1" });
    expect(newsletterState({ granted: false, version: "v1", created_at: "2026-12-09T10:00:00Z" })).toEqual({ subscribed: false, since: null, version: "v1" });
  });

  it("nur ein ausdrückliches Häkchen zählt", () => {
    expect(optedIn("on")).toBe(true);
    expect(optedIn(null)).toBe(false);
    expect(optedIn("")).toBe(false);
    expect(optedIn("false")).toBe(false);
  });

  it("Text nennt Inhalte und Widerruf, Version passt in die Datenbankspalte", () => {
    expect(NEWSLETTER_CONSENT_TEXT).toMatch(/Neuigkeiten/);
    expect(NEWSLETTER_CONSENT_TEXT).toMatch(/Angebote/);
    expect(NEWSLETTER_CONSENT_TEXT).toMatch(/widerrufbar/);
    expect(NEWSLETTER_CONSENT_VERSION.length).toBeLessThanOrEqual(60);
  });
});
