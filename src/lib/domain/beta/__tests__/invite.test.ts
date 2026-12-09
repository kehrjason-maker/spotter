import { describe, expect, it } from "vitest";
import { inviteStatusMessage, normalizeInviteCode } from "../invite";

describe("inviteStatusMessage", () => {
  it("erlaubt offene Registrierung und gültige Codes", () => {
    expect(inviteStatusMessage("open", "")).toBeNull();
    expect(inviteStatusMessage("ok", "BETA-1234-5678-9ABC")).toBeNull();
  });
  it("unterscheidet fehlenden und ungültigen Code", () => {
    expect(inviteStatusMessage("invalid", "")).toMatch(/geschlossenen Beta/);
    expect(inviteStatusMessage("invalid", "FALSCH")).toMatch(/ungültig/);
  });
  it("meldet volle Beta und unbekannte Antworten verständlich", () => {
    expect(inviteStatusMessage("full", "X")).toMatch(/voll/);
    expect(inviteStatusMessage("???", "X")).toMatch(/später/);
  });
});

describe("normalizeInviteCode", () => {
  it("entfernt Leerzeichen und vereinheitlicht Großschreibung", () => {
    expect(normalizeInviteCode(" beta-ab12 -cd34 ")).toBe("BETA-AB12-CD34");
    expect(normalizeInviteCode(null)).toBe("");
    expect(normalizeInviteCode("x".repeat(60))).toHaveLength(40);
  });
});
