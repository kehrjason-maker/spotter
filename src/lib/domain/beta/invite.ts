/** Antwort von `beta_invite_status` (Migration 0020) → verständliche Meldung; null = Registrierung erlaubt. */
export type InviteStatus = "open" | "ok" | "invalid" | "full";

export function inviteStatusMessage(status: string, code: string): string | null {
  switch (status) {
    case "open":
    case "ok":
      return null;
    case "full":
      return "Die geschlossene Beta ist im Moment voll. Bitte melde dich bei der Person, die dich eingeladen hat.";
    case "invalid":
      return code
        ? "Dieser Einladungscode ist ungültig, abgelaufen oder bereits verwendet."
        : "Spotter ist gerade in einer geschlossenen Beta. Bitte gib deinen Einladungscode ein.";
    default:
      return "Registrierung gerade nicht möglich. Bitte versuche es später erneut.";
  }
}

/** Einladungscode aus Eingabe oder Link normalisieren (Leerzeichen raus, Großbuchstaben, höchstens 40 Zeichen). */
export function normalizeInviteCode(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, "").toUpperCase().slice(0, 40);
}
