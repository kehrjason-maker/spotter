import { describe, expect, it } from "vitest";
import { coarseAgent, normalizeArea, scrubMessage } from "../sanitize";

describe("scrubMessage", () => {
  it("entfernt E-Mail, Tokens, Schlüssel und Query-Strings", () => {
    const msg = scrubMessage(
      "fail for anna@example.com at https://x.supabase.co/rest/v1/foo?apikey=sb_publishable_abc123 with eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefgh sb_secret_XYZ123",
    );
    expect(msg).not.toMatch(/anna|apikey|eyJ|sb_secret/);
    expect(msg).toContain("[email]");
    expect(msg).toContain("https://x.supabase.co/rest/v1/foo");
  });
  it("ersetzt IDs und lange Zahlen, kürzt auf 300 Zeichen", () => {
    expect(scrubMessage("workout 3f2b1c4d-1111-2222-3333-444455556666 code 1234567")).toBe("workout :id code #");
    expect(scrubMessage("x".repeat(400))).toHaveLength(300);
  });
  it("nimmt Error-Objekte und unbekannte Werte an", () => {
    expect(scrubMessage(new TypeError("boom"))).toBe("TypeError: boom");
    expect(scrubMessage(undefined)).toBe("");
  });
});

describe("normalizeArea", () => {
  it("fasst Seiten mit IDs zusammen und verwirft Query/Hash", () => {
    expect(normalizeArea("/training/history/3f2b1c4d-1111-2222-3333-444455556666?x=1#a")).toBe("/training/history/:id");
    expect(normalizeArea("https://spotter.app/share/plan/AbCdEfGhIjKlMnOpQrStUv")).toBe("/share/plan/:id");
    expect(normalizeArea(null)).toBeNull();
  });
});

describe("coarseAgent", () => {
  it("liefert nur System und Browser", () => {
    expect(coarseAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("iOS Safari");
    expect(coarseAgent("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36")).toBe("Android Chrome");
    expect(coarseAgent(null)).toBeNull();
  });
});
