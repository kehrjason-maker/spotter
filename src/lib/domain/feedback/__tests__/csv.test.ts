import { describe, expect, it } from "vitest";
import { csvCell, feedbackCsv } from "../csv";

describe("feedbackCsv", () => {
  it("maskiert Trennzeichen, Anführungszeichen und Zeilenumbrüche", () => {
    expect(csvCell('a;b "c"\nd')).toBe('"a;b ""c""\nd"');
    expect(csvCell(null)).toBe("");
  });
  it("verhindert Formeln in Tabellenprogrammen", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-5")).toBe("'-5");
  });
  it("schreibt Kopfzeile und eine Zeile je Eintrag", () => {
    const csv = feedbackCsv([
      { id: "1", created_at: "2026-12-08", category: "bug", message: "x", details: null, area: null, page: null, app_version: "0.9", status: "new", reporter: "ab12", screenshot_path: null, tech_info: { online: true } },
    ]);
    const lines = csv.replace("﻿", "").trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^created_at;category;status;message/);
    expect(lines[1]).toContain('"{""online"":true}"');
  });
});
