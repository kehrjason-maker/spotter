// Fasst Lighthouse-JSONs zusammen (Median je Seite).
import { readdirSync, readFileSync } from "node:fs";
const dir = process.argv[2];
const by = {};
for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  const r = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  const page = f.replace(/_\d+\.json$/, "").replace(/_/g, "/");
  const a = r.audits;
  (by[page] ??= []).push({
    score: Math.round(r.categories.performance.score * 100),
    fcp: a["first-contentful-paint"].numericValue,
    lcp: a["largest-contentful-paint"].numericValue,
    tbt: a["total-blocking-time"].numericValue,
    cls: a["cumulative-layout-shift"].numericValue,
    js: (a["resource-summary"]?.details?.items ?? []).find((i) => i.resourceType === "script")?.transferSize ?? null,
    finalUrl: r.finalDisplayedUrl,
  });
}
const med = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
console.log("| Seite | Score | FCP | LCP | TBT | CLS | JS (übertragen) |");
console.log("|---|---|---|---|---|---|---|");
for (const [p, runs] of Object.entries(by)) {
  const m = (k) => med(runs.map((r) => r[k]));
  const redirected = runs.some((r) => !r.finalUrl.endsWith(p));
  console.log(`| ${p}${redirected ? " (umgeleitet!)" : ""} | ${m("score")} | ${(m("fcp") / 1000).toFixed(2)} s | ${(m("lcp") / 1000).toFixed(2)} s | ${Math.round(m("tbt"))} ms | ${m("cls").toFixed(3)} | ${Math.round(m("js") / 1024)} KB |`);
}
