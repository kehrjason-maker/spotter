/**
 * SSRF-Schutz: erkennt Adressen, die nie von serverseitigen Abrufen erreicht werden dürfen
 * (lokal, privat, Link-Local, Carrier-NAT, Multicast, reserviert, IPv4-in-IPv6).
 */
import { isIP } from "node:net";

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0;
}

const V4_BLOCKED: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

function inV4(ip: string, [base, bits]: [string, number]) {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (v4ToInt(ip) & mask) === (v4ToInt(base) & mask);
}

/** Erweitert eine IPv6-Adresse auf 8 Gruppen à 16 Bit. */
function expandV6(ip: string): number[] | null {
  let s = ip.toLowerCase().split("%")[0];
  // eingebettete IPv4 (z. B. ::ffff:127.0.0.1)
  const v4 = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const n = v4ToInt(v4[1]);
    s = s.replace(v4[1], `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`);
  }
  const [head, tail] = s.split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  if (tail === undefined && h.length !== 8) return null;
  const fill = new Array(8 - h.length - t.length).fill("0");
  const parts = [...h, ...(tail !== undefined ? fill : []), ...t].map((x) => parseInt(x || "0", 16));
  return parts.length === 8 && parts.every((p) => Number.isFinite(p) && p >= 0 && p <= 0xffff) ? parts : null;
}

export function isBlockedAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return V4_BLOCKED.some((r) => inV4(ip, r));
  if (kind !== 6) return true;
  const p = expandV6(ip);
  if (!p) return true;
  if (p.every((x) => x === 0)) return true; // ::
  if (p.slice(0, 7).every((x) => x === 0) && p[7] === 1) return true; // ::1
  // IPv4-mapped/-compatible und NAT64: eingebettete IPv4 prüfen
  if (p.slice(0, 5).every((x) => x === 0) && (p[5] === 0xffff || p[5] === 0)) {
    return isBlockedAddress(`${p[6] >> 8}.${p[6] & 0xff}.${p[7] >> 8}.${p[7] & 0xff}`);
  }
  if (p[0] === 0x64 && p[1] === 0xff9b) return isBlockedAddress(`${p[6] >> 8}.${p[6] & 0xff}.${p[7] >> 8}.${p[7] & 0xff}`);
  if ((p[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 Unique Local
  if ((p[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-Local
  if ((p[0] & 0xff00) === 0xff00) return true; // ff00::/8 Multicast
  if (p[0] === 0x2001 && p[1] === 0x0db8) return true; // Dokumentation
  return false;
}
