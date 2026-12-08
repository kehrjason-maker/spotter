import { z } from "zod";

/** Kategorien im Formular „Feedback geben“ (Reihenfolge = Anzeige). Ältere Kategorien bleiben in der Datenbank gültig. */
export const FEEDBACK_CATEGORIES = ["bug", "improvement", "missing_exercise", "missing_food", "usability", "performance", "general"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  bug: "Fehler melden",
  improvement: "Verbesserung vorschlagen",
  missing_exercise: "Fehlende Übung melden",
  missing_food: "Fehlendes Lebensmittel melden",
  usability: "Bedienungsproblem melden",
  performance: "Performanceproblem melden",
  general: "Allgemeines Feedback",
};

/** Beschriftung auch für alte Einträge (Verwaltung). */
export const FEEDBACK_ANY_LABELS: Record<string, string> = {
  ...FEEDBACK_CATEGORY_LABELS,
  annoying: "Nervt (alt)",
  slow: "Langsam (alt)",
  unclear: "Unklar (alt)",
  idea: "Idee (alt)",
};

export const FEEDBACK_PLACEHOLDERS: Record<FeedbackCategory, string> = {
  bug: "Was ist passiert? z. B. „Satz wurde nach dem Abhaken nicht gespeichert“",
  improvement: "Was würde dir helfen?",
  missing_exercise: "Name der Übung oder des Geräts",
  missing_food: "Produkt, Marke, ggf. Barcode",
  usability: "Was war unklar oder umständlich?",
  performance: "Was war langsam? z. B. „Wechsel zu Ernährung dauert lange“",
  general: "Dein Feedback in einem Satz",
};

export const FEEDBACK_AREAS = ["today", "training", "workout", "plans", "exercises", "nutrition", "progress", "profile", "signup", "other"] as const;
export type FeedbackArea = (typeof FEEDBACK_AREAS)[number];
export const FEEDBACK_AREA_LABELS: Record<FeedbackArea, string> = {
  today: "Heute",
  training: "Trainingsübersicht",
  workout: "Laufendes Training",
  plans: "Trainingspläne / Import",
  exercises: "Übungen",
  nutrition: "Ernährung",
  progress: "Fortschritt",
  profile: "Profil / Einstellungen",
  signup: "Registrierung / Anmeldung",
  other: "Sonstiges",
};

/** Bereich aus dem Pfad ableiten, von dem aus das Feedback geöffnet wurde (Vorauswahl, änderbar). */
export function areaFromPath(path: string | null | undefined): FeedbackArea | null {
  if (!path) return null;
  if (path.startsWith("/workout")) return "workout";
  if (path.startsWith("/training/plans") || path.startsWith("/training/import") || path.startsWith("/training/builder")) return "plans";
  if (path.startsWith("/training/exercises")) return "exercises";
  if (path.startsWith("/training")) return "training";
  if (path.startsWith("/today")) return "today";
  if (path.startsWith("/nutrition")) return "nutrition";
  if (path.startsWith("/progress")) return "progress";
  if (path.startsWith("/profile") || path.startsWith("/onboarding")) return "profile";
  if (/^\/(login|signup|reset-password|update-password|welcome)/.test(path)) return "signup";
  return null;
}

/** Technische Angaben – nur mit Zustimmung, nur diese Schlüssel, keine Inhalte. */
export const techInfoSchema = z
  .object({
    agent: z.string().max(40).nullable(),
    viewport: z.string().max(20),
    screen: z.string().max(20),
    pixelRatio: z.number().min(0).max(10),
    standalone: z.boolean(),
    online: z.boolean(),
    language: z.string().max(20),
    timezone: z.string().max(60),
    serviceWorker: z.boolean(),
    colorScheme: z.enum(["dark", "light"]),
  })
  .strict();
export type TechInfo = z.infer<typeof techInfoSchema>;

export const feedbackInputSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES),
  message: z.string().trim().min(3, "Bitte kurz beschreiben (mind. 3 Zeichen).").max(200, "Die Kurzbeschreibung darf höchstens 200 Zeichen haben."),
  details: z
    .string()
    .trim()
    .max(4000, "Die Beschreibung darf höchstens 4000 Zeichen haben.")
    .transform((s) => (s === "" ? null : s))
    .nullable(),
  area: z.enum(FEEDBACK_AREAS).nullable(),
  page: z.string().max(200).nullable(),
  techInfo: techInfoSchema.nullable(),
  screenshotPath: z.string().max(200).nullable(),
});
export type FeedbackInput = z.input<typeof feedbackInputSchema>;

/** Screenshot-Pfad muss im eigenen Ordner liegen: „<userId>/<uuid>.(jpg|png|webp)“. */
export function isOwnScreenshotPath(path: string, userId: string): boolean {
  return new RegExp(`^${userId}/[0-9a-f-]{36}\\.(jpg|png|webp)$`).test(path);
}
