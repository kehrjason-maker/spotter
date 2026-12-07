// Verzögert jede Anfrage an die lokale Supabase um DELAY ms (Annäherung an Netz + Datenbank der Live-Umgebung)
// und protokolliert Anfragen je Sekunde (Pfad, Startzeit), um Wasserfälle sichtbar zu machen.
import http from "node:http";
const DELAY = Number(process.env.DELAY ?? 20);
const log = [];
http.createServer((req, res) => {
  const t0 = Date.now();
  if (req.url === "/__log") { res.end(JSON.stringify(log.splice(0))); return; }
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => setTimeout(() => {
    const p = http.request({ host: "127.0.0.1", port: 54321, path: req.url, method: req.method, headers: req.headers }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
      r.on("end", () => log.push({ m: req.method, u: req.url.slice(0, 90), t0, t1: Date.now() }));
    });
    p.on("error", () => { res.writeHead(502); res.end(); });
    p.end(Buffer.concat(chunks));
  }, DELAY));
}).listen(54331);
