/** App-Version (package.json) und Build (Git-Commit), zur Build-Zeit über next.config.ts gesetzt. */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0-dev";
export const APP_BUILD = process.env.NEXT_PUBLIC_APP_BUILD ?? "lokal";
/** Kurzform für Feedback und Fehlermeldungen, z. B. „0.9.0-beta.1+a1b2c3d“. */
export const APP_VERSION_LABEL = `${APP_VERSION}+${APP_BUILD}`;
