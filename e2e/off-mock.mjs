// Kleiner Ersatz für Open Food Facts in E2E-Tests (die echte API ist in der Testumgebung nicht erreichbar
// und darf laut Nutzungsbedingungen nicht für automatisierte Tests belastet werden).
import { createServer } from "node:http";

const products = [
  {
    code: "4006381333931",
    product_name: "High Protein Pudding Chocolate",
    product_name_de: "High Protein Pudding Schoko",
    brands: "Ehrmann",
    quantity: "200 g",
    product_quantity: "200",
    product_quantity_unit: "g",
    serving_size: "1 Becher (200 g)",
    serving_quantity: 200,
    nutriments: { "energy-kcal_100g": 75, proteins_100g: 10, carbohydrates_100g: 5.4, fat_100g: 1.5 },
  },
  { code: "96385074", product_name: "Ohne Nährwerte", brands: "X", nutriments: {} },
];

const port = Number(process.env.OFF_MOCK_PORT ?? 4599);
createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  res.setHeader("content-type", "application/json");
  if (url.pathname === "/cgi/search.pl") {
    const q = (url.searchParams.get("search_terms") ?? "").toLowerCase();
    // Simulierter Ausfall von Open Food Facts (Regressionstest lokale Grundnahrungsmittel).
    if (q.includes("banane")) {
      res.statusCode = 503;
      return res.end(JSON.stringify({ error: "Service Unavailable" }));
    }
    const hits = products.filter((p) => q.split(/\s+/).some((t) => `${p.brands} ${p.product_name_de ?? p.product_name}`.toLowerCase().includes(t)));
    return res.end(JSON.stringify({ count: hits.length, products: hits }));
  }
  const m = url.pathname.match(/^\/api\/v2\/product\/(\d+)$/);
  if (m) {
    const p = products.find((x) => x.code === m[1]);
    res.statusCode = p ? 200 : 404;
    return res.end(JSON.stringify(p ? { status: 1, product: p } : { status: 0 }));
  }
  res.statusCode = 404;
  res.end("{}");
}).listen(port, () => console.log(`OFF-Mock auf ${port}`));
