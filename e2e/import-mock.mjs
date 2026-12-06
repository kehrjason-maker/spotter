// Ersatzdienste für E2E-Tests des Plan-Imports: Alpha-Progression-Freigabeseite (echte Seitenstruktur,
// siehe src/lib/domain/import/__tests__/fixtures) und die offizielle Hevy-API (Schema laut api.hevyapp.com/docs).
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const ap = readFileSync(new URL("../src/lib/domain/import/__tests__/fixtures/alpha-progression-plan.html", import.meta.url), "utf8");
const KEY = "test-hevy-key-123456";
const routine = (id, title, exercises) => ({ id, title, folder_id: 7, exercises });
const set = (type, start, end, weight = null) => ({ index: 0, type, weight_kg: weight, reps: null, rep_range: { start, end } });
const routines = [
  routine("r-upper", "Upper", [
    { index: 0, title: "Bench Press (Barbell)", rest_seconds: 150, notes: "Schulterblätter zurück", superset_id: null, sets: [set("warmup", 10, 10, 40), set("normal", 6, 8, 80), set("normal", 6, 8, 80), set("normal", 6, 8, 80)] },
    { index: 1, title: "Lateral Raise (Dumbbell)", rest_seconds: 60, notes: null, superset_id: 0, sets: [set("normal", 12, 15), set("normal", 12, 15)] },
    { index: 2, title: "Triceps Pushdown", rest_seconds: 60, notes: null, superset_id: 0, sets: [set("normal", 10, 12), set("failure", 10, 12)] },
  ]),
  routine("r-lower", "Lower", [
    { index: 0, title: "Squat (Barbell)", rest_seconds: 180, notes: null, superset_id: null, sets: [set("normal", 5, 5), set("normal", 5, 5), set("normal", 5, 5)] },
    { index: 1, title: "Seated Leg Curl (Machine)", rest_seconds: 90, notes: null, superset_id: null, sets: [set("normal", 10, 12), set("normal", 10, 12)] },
  ]),
];

const port = Number(process.env.IMPORT_MOCK_PORT ?? 4600);
createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  // Alpha Progression
  if (url.pathname === "/4R4fpu") {
    res.writeHead(301, { location: "/de/4R4fpu" });
    return res.end();
  }
  if (url.pathname === "/de/4R4fpu") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(ap);
  }
  // Hevy-API
  if (url.pathname.startsWith("/v1/")) {
    res.setHeader("content-type", "application/json");
    if (req.headers["api-key"] !== KEY) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: "Unauthorized" }));
    }
    if (url.pathname === "/v1/routine_folders") return res.end(JSON.stringify({ page: 1, page_count: 1, routine_folders: [{ id: 7, index: 0, title: "Upper/Lower" }] }));
    if (url.pathname === "/v1/routines") return res.end(JSON.stringify({ page: 1, page_count: 1, routines }));
    const m = url.pathname.match(/^\/v1\/routines\/([\w-]+)$/);
    const r = m && routines.find((x) => x.id === m[1]);
    if (r) return res.end(JSON.stringify({ routine: r }));
  }
  res.writeHead(404, { "content-type": "text/html" });
  res.end("<html><body>Not found</body></html>");
}).listen(port, "127.0.0.1", () => console.log(`import mock on ${port}`));
