/**
 * Erkennung von Freigabelinks. Nur hier gelistete Formate werden serverseitig abgerufen;
 * alles andere wird transparent als nicht unterstützt gemeldet.
 */

export type LinkApp = "alpha_progression" | "hevy" | "strong" | "boostcamp" | "jefit" | "fitbod" | "spotter" | "unknown";

export const LINK_APP_LABELS_DE: Record<LinkApp, string> = {
  alpha_progression: "Alpha Progression",
  hevy: "Hevy",
  strong: "Strong",
  boostcamp: "Boostcamp",
  jefit: "JEFIT",
  fitbod: "Fitbod",
  spotter: "Spotter",
  unknown: "Unbekannte App",
};

export type LinkInfo =
  | { app: "alpha_progression"; supported: true; code: string; url: string }
  | { app: "spotter"; supported: true; token: string }
  | { app: Exclude<LinkApp, "spotter">; supported: false; reason: string; alternatives: string[] }
  | { app: "invalid"; supported: false; reason: string; alternatives: string[] };

export const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{22,64}$/;

const ALTERNATIVES_GENERIC = ["Plan als Text einfügen", "CSV- oder JSON-Datei hochladen"];

/** Für Spotter-Links akzeptierte Hosts (eigene Domain(s) und lokale Entwicklung). */
export function isOwnHost(host: string, ownHosts: string[]): boolean {
  const h = host.toLowerCase();
  return ownHosts.map((x) => x.toLowerCase()).includes(h) || h === "localhost" || h === "127.0.0.1";
}

export function detectLink(raw: string, ownHosts: string[] = []): LinkInfo {
  const input = raw.trim();
  if (input.length > 500) return { app: "invalid", supported: false, reason: "Der Link ist zu lang.", alternatives: ALTERNATIVES_GENERIC };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return { app: "invalid", supported: false, reason: "Das ist kein gültiger Link.", alternatives: ALTERNATIVES_GENERIC };
  }
  if (url.username || url.password) return { app: "invalid", supported: false, reason: "Links mit Zugangsdaten werden nicht verarbeitet.", alternatives: ALTERNATIVES_GENERIC };
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.replace(/\/+$/, "");

  const share = path.match(/^\/share\/plan\/([A-Za-z0-9_-]+)$/);
  if (share && isOwnHost(url.hostname, ownHosts)) {
    if (!SHARE_TOKEN_RE.test(share[1])) return { app: "invalid", supported: false, reason: "Der Spotter-Freigabelink ist unvollständig.", alternatives: [] };
    return { app: "spotter", supported: true, token: share[1] };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:")
    return { app: "invalid", supported: false, reason: "Nur Web-Links (https) werden unterstützt.", alternatives: ALTERNATIVES_GENERIC };

  if (host === "alphaprogression.com") {
    const m = path.match(/^(?:\/[a-z]{2})?\/([A-Za-z0-9]{4,16})$/);
    if (m && /[0-9A-Z]/.test(m[1])) return { app: "alpha_progression", supported: true, code: m[1], url: `https://alphaprogression.com/${m[1]}` };
    return {
      app: "alpha_progression",
      supported: false,
      reason: "Das ist kein Alpha-Progression-Freigabelink. In der App: Plan öffnen → Teilen → Link kopieren.",
      alternatives: ALTERNATIVES_GENERIC,
    };
  }
  if (host === "hevy.com" || host === "hevyapp.com")
    return {
      app: "hevy",
      supported: false,
      reason:
        "Hevy-Freigabelinks laden den Plan über eine geschützte Hevy-Schnittstelle, die Spotter nicht nutzen darf. Ein direkter Import über den Link ist deshalb nicht möglich.",
      alternatives: [
        "Hevy-API-Schlüssel verwenden (Hevy Pro): Routinen direkt und vollständig übernehmen",
        "Hevy-Seite des Links öffnen, Inhalt markieren, kopieren und als Text einfügen",
        "Hevy-Trainings-Export (CSV) hochladen",
      ],
    };
  if (host === "strong.app.link" || host.endsWith("strong.app") || host === "strongapp.io")
    return {
      app: "strong",
      supported: false,
      reason: "Strong-Links öffnen nur die Strong-App; es gibt keine öffentlich lesbare Planseite.",
      alternatives: ["Strong-Trainings-Export (CSV) hochladen", "Plan als Text einfügen"],
    };
  if (host === "boostcamp.app" || host.endsWith(".boostcamp.app") || host === "boostcamp.page.link")
    return {
      app: "boostcamp",
      supported: false,
      reason: "Boostcamp stellt Programme nur in der eigenen App bzw. hinter Anmeldung bereit; es gibt keine offizielle Schnittstelle für den Import.",
      alternatives: ["Plan als Text einfügen"],
    };
  if (host === "jefit.com") return { app: "jefit", supported: false, reason: "JEFIT-Links werden nicht unterstützt.", alternatives: ALTERNATIVES_GENERIC };
  if (host === "fitbod.me" || host === "fitbod.com") return { app: "fitbod", supported: false, reason: "Fitbod-Links werden nicht unterstützt.", alternatives: ALTERNATIVES_GENERIC };
  return {
    app: "unknown",
    supported: false,
    reason: "Links dieser Seite werden nicht unterstützt. Unterstützt: Alpha Progression und Spotter.",
    alternatives: ALTERNATIVES_GENERIC,
  };
}
