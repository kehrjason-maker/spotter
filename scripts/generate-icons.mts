/**
 * Erzeugt alle PNG-Icons aus den PNG-Quelle in /brand.
 * Aufruf: pnpm icons
 */
import sharp from "sharp";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const p = (rel: string) => new URL(rel, root).pathname;
const appIcon = readFileSync(p("brand/spotter.png"));
const maskable = appIcon;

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
const png = await sharp(appIcon).resize(128).png().toBuffer();
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><image width="128" height="128" href="data:image/png;base64,${png.toString("base64")}"/></svg>`;
for (const file of ["src/app/icon.svg", "public/icons/mark.svg", "brand/mark.svg","brand/app-icon.svg","brand/maskable-icon.svg"]) writeFileSync(p(file),svg);
