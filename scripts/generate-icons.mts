/**
 * Erzeugt alle PNG-Icons aus den SVG-Quellen in /brand.
 * Aufruf: pnpm icons
 */
import sharp from "sharp";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const p = (rel: string) => new URL(rel, root).pathname;
const appIcon = readFileSync(p("brand/app-icon.svg"));
const maskable = readFileSync(p("brand/maskable-icon.svg"));

mkdirSync(p("public/icons"), { recursive: true });
mkdirSync(p("brand/native"), { recursive: true });

const jobs: [Buffer, number, string][] = [
  [appIcon, 192, "public/icons/icon-192.png"],
  [appIcon, 512, "public/icons/icon-512.png"],
  [maskable, 192, "public/icons/maskable-192.png"],
  [maskable, 512, "public/icons/maskable-512.png"],
  [maskable, 180, "src/app/apple-icon.png"], // iOS rundet selbst ab → vollflächig
  [appIcon, 32, "public/icons/favicon-32.png"],
  [maskable, 1024, "brand/native/ios-app-icon-1024.png"],
  [maskable, 512, "brand/native/android-play-icon-512.png"],
];

for (const [svg, size, out] of jobs) {
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(p(out));
  console.log("✓", out);
}
copyFileSync(p("brand/app-icon.svg"), p("src/app/icon.svg"));
copyFileSync(p("brand/mark.svg"), p("public/icons/mark.svg"));
console.log("✓ src/app/icon.svg");
