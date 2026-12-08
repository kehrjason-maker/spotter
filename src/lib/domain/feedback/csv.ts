/** CSV für den Feedback-Export (Semikolon, UTF-8 mit BOM → öffnet in deutschem Excel korrekt). */
export interface FeedbackRow {
  id: string;
  created_at: string;
  category: string;
  message: string;
  details: string | null;
  area: string | null;
  page: string | null;
  app_version: string | null;
  status: string;
  reporter: string;
  screenshot_path: string | null;
  tech_info: Record<string, unknown> | null;
}

const COLUMNS: (keyof FeedbackRow)[] = ["created_at", "category", "status", "message", "details", "area", "page", "app_version", "reporter", "screenshot_path", "tech_info", "id"];

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = typeof v === "object" ? JSON.stringify(v) : String(v);
  // Formel-Injektion in Tabellenprogrammen verhindern
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function feedbackCsv(rows: FeedbackRow[]): string {
  const lines = [COLUMNS.join(";"), ...rows.map((r) => COLUMNS.map((c) => csvCell(r[c])).join(";"))];
  return "﻿" + lines.join("\r\n") + "\r\n";
}
