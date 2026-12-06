import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { isBlockedAddress } from "@/lib/net/ip";

/**
 * Abruf externer Seiten/Schnittstellen für den Plan-Import mit SSRF-Schutz:
 * - nur https und nur ausdrücklich erlaubte Hosts (auch für jede Weiterleitung),
 * - DNS-Auflösung wird beim Verbindungsaufbau geprüft (keine privaten/lokalen Adressen,
 *   schützt auch vor DNS-Rebinding zwischen Prüfung und Verbindung),
 * - Zeitlimit, Größenlimit, keine Cookies/Zugangsdaten, höchstens 3 Weiterleitungen.
 */

export class FetchBlockedError extends Error {}
export class FetchFailedError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface SafeFetchOptions {
  allowedHosts: string[];
  maxBytes: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** Nur für lokale Testdienste aus der Server-Konfiguration (nie aus Nutzereingaben). */
  allowLocalForTests?: boolean;
}

const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = addresses as unknown as LookupAddress[];
    const bad = list.find((a) => isBlockedAddress(a.address));
    if (bad || list.length === 0) return callback(new FetchBlockedError("Ziel-Adresse nicht erlaubt."), "", 4);
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

export function checkUrl(raw: string, opts: Pick<SafeFetchOptions, "allowedHosts" | "allowLocalForTests">): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchBlockedError("Ungültige Adresse.");
  }
  const local = opts.allowLocalForTests && url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  if (!local && url.protocol !== "https:") throw new FetchBlockedError("Nur https ist erlaubt.");
  if (url.username || url.password) throw new FetchBlockedError("Adressen mit Zugangsdaten sind nicht erlaubt.");
  if (!local && !opts.allowedHosts.includes(url.hostname.toLowerCase())) throw new FetchBlockedError(`Host ${url.hostname} ist nicht freigegeben.`);
  if (url.port && !local && url.port !== "443") throw new FetchBlockedError("Port nicht erlaubt.");
  return url;
}

export async function safeFetchText(raw: string, opts: SafeFetchOptions): Promise<{ status: number; body: string; finalUrl: string; contentType: string }> {
  let url = checkUrl(raw, opts);
  for (let hop = 0; hop <= 3; hop++) {
    const res = await requestOnce(url, opts);
    if (res.status >= 300 && res.status < 400 && res.location) {
      url = checkUrl(new URL(res.location, url).toString(), opts);
      continue;
    }
    return { status: res.status, body: res.body, finalUrl: url.toString(), contentType: res.contentType };
  }
  throw new FetchFailedError("Zu viele Weiterleitungen.");
}

function requestOnce(url: URL, opts: SafeFetchOptions): Promise<{ status: number; body: string; location?: string; contentType: string }> {
  const local = opts.allowLocalForTests && url.protocol === "http:";
  const mod = local ? http : https;
  return new Promise((resolve, reject) => {
    const req = mod.request(
      url,
      {
        method: "GET",
        headers: { "user-agent": "SpotterPlanImport/1.0", accept: "text/html,application/json;q=0.9", "accept-encoding": "identity", ...opts.headers },
        lookup: local ? undefined : safeLookup,
        timeout: opts.timeoutMs ?? 8000,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : undefined;
        const contentType = String(res.headers["content-type"] ?? "");
        const declared = Number(res.headers["content-length"] ?? 0);
        if (declared > opts.maxBytes) {
          res.destroy();
          return reject(new FetchFailedError("Antwort zu groß.", status));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > opts.maxBytes) {
            res.destroy();
            reject(new FetchFailedError("Antwort zu groß.", status));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => resolve({ status, location, contentType, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", (e) => reject(e));
      },
    );
    req.on("timeout", () => req.destroy(new FetchFailedError("Zeitüberschreitung beim Abruf.")));
    req.on("error", (e) => reject(e instanceof FetchBlockedError || e instanceof FetchFailedError ? e : new FetchFailedError("Die Seite ist nicht erreichbar.")));
    req.end();
  });
}
