/**
 * Bereitet die erzeugten anatomischen Übungsbilder für die App auf.
 *
 * Eingabe: ein Ordner mit Roh-PNGs `<übungs-id>.png` (weißer Hintergrund, Start- und Endposition nebeneinander,
 * erzeugt mit den Prompts aus data/exercise-images/prompts.json). Die Rohbilder liegen nicht im Repository.
 * Ausgabe:
 *  - public/exercises/<version>/<id>.webp        großes Bild (Detailseite), transparent, zugeschnitten
 *  - public/exercises/<version>/thumb/<id>.webp  Vorschaubild (Endposition), quadratisch, transparent
 *  - src/lib/domain/exercises/image-ids.ts       Liste der Übungen mit Bild (eine Quelle für die App)
 *
 * Aufruf: pnpm tsx scripts/exercises/process-images.mts <rohordner>
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { EXERCISE_IMAGE_VERSION } from "../../src/lib/domain/exercises/image-version";

const rawDir = process.argv[2];
if (!rawDir) throw new Error("Rohordner fehlt");
const outDir = path.join("public/exercises", EXERCISE_IMAGE_VERSION);
fs.mkdirSync(path.join(outDir, "thumb"), { recursive: true });

const WORK = 1024; // Arbeitsauflösung für die Freistellung
const FULL_WIDTH = 960;
const THUMB = 192;

/** Hintergrund = fast weiße Flächen, die den Rand berühren oder groß sind (Lücken zwischen Armen, unter der Bank). */
function backgroundMask(rgb: Buffer, w: number, h: number): Uint8Array {
  const n = w * h;
  const near = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const mn = Math.min(r, g, b), mx = Math.max(r, g, b);
    near[i] = mn > 232 && mx - mn < 14 ? 1 : 0;
  }
  const label = new Int32Array(n);
  const bg = new Uint8Array(n);
  const stack: number[] = [];
  let next = 1;
  const minArea = Math.round(n * 0.0004);
  for (let s = 0; s < n; s++) {
    if (!near[s] || label[s]) continue;
    const pix: number[] = [];
    let border = false;
    label[s] = next;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      pix.push(p);
      const x = p % w, y = (p - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (q < 0 || q >= n) continue;
        if ((q === p - 1 && x === 0) || (q === p + 1 && x === w - 1)) continue;
        if (near[q] && !label[q]) {
          label[q] = next;
          stack.push(q);
        }
      }
    }
    if (border || pix.length >= minArea) for (const p of pix) bg[p] = 1;
    next++;
  }
  return bg;
}

function bbox(alpha: Uint8Array, w: number, h: number, x0 = 0, x1 = w) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++)
    for (let x = x0; x < x1; x++)
      if (alpha[y * w + x] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/** Markiert alle zusammenhängenden Vordergrundteile, deren Schwerpunkt in der rechten Bildhälfte liegt. */
function rightHalfParts(alpha: Uint8Array, w: number, h: number): Uint8Array {
  const n = w * h;
  const seen = new Uint8Array(n);
  const out = new Uint8Array(n);
  const stack: number[] = [];
  for (let s = 0; s < n; s++) {
    if (!alpha[s] || seen[s]) continue;
    const pix: number[] = [];
    let sx = 0;
    seen[s] = 1;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      pix.push(p);
      const x = p % w;
      sx += x;
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (q < 0 || q >= n) continue;
        if ((q === p - 1 && x === 0) || (q === p + 1 && x === w - 1)) continue;
        if (alpha[q] && !seen[q]) {
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    if (sx / pix.length > w / 2) for (const p of pix) out[p] = 255;
  }
  return out;
}

const ids: string[] = [];
for (const file of fs.readdirSync(rawDir).filter((f) => f.endsWith(".png")).sort()) {
  const id = file.replace(/\.png$/, "");
  const { data, info } = await sharp(path.join(rawDir, file)).removeAlpha().resize(WORK, WORK, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const bg = backgroundMask(data, w, h);
  const rgba = Buffer.alloc(w * h * 4);
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = data[i * 3];
    rgba[i * 4 + 1] = data[i * 3 + 1];
    rgba[i * 4 + 2] = data[i * 3 + 2];
    alpha[i] = bg[i] ? 0 : 255;
    rgba[i * 4 + 3] = alpha[i];
  }
  // Weiche Kante: Alphakanal leicht weichzeichnen.
  const soft = await sharp(Buffer.from(alpha), { raw: { width: w, height: h, channels: 1 } }).blur(0.6).extractChannel(0).raw().toBuffer();
  if (soft.length !== w * h) throw new Error(`Alphakanal hat falsche Größe: ${soft.length}`);
  for (let i = 0; i < w * h; i++) rgba[i * 4 + 3] = soft[i];
  const img = () => sharp(rgba, { raw: { width: w, height: h, channels: 4 } });

  const pad = 12;
  const all = bbox(alpha, w, h);
  const full = { left: Math.max(0, all.left - pad), top: Math.max(0, all.top - pad), width: 0, height: 0 };
  full.width = Math.min(w - full.left, all.width + 2 * pad);
  full.height = Math.min(h - full.top, all.height + 2 * pad);
  await img().extract(full).resize({ width: FULL_WIDTH, withoutEnlargement: true }).webp({ quality: 80, alphaQuality: 90, effort: 5 }).toFile(path.join(outDir, `${id}.webp`));

  // Vorschau: rechte Hälfte (Endposition), quadratisch eingepasst.
  // Endposition = alle zusammenhängenden Bildteile, deren Mitte rechts liegt (Figur mit Gerät).
  const right = rightHalfParts(alpha, w, h);
  for (let i = 0; i < w * h; i++) if (!right[i]) rgba[i * 4 + 3] = 0;
  const end = bbox(right, w, h);
  const side = Math.max(end.width, end.height) + 2 * pad;
  const cx = end.left + end.width / 2, cy = end.top + end.height / 2;
  const box = { left: Math.round(cx - side / 2), top: Math.round(cy - side / 2), width: side, height: side };
  const ext = {
    left: Math.max(0, -box.left),
    top: Math.max(0, -box.top),
    right: Math.max(0, box.left + side - w),
    bottom: Math.max(0, box.top + side - h),
  };
  const padded = await img().extend({ ...ext, background: { r: 0, g: 0, b: 0, alpha: 0 } }).raw().toBuffer({ resolveWithObject: true });
  await sharp(padded.data, { raw: { width: padded.info.width, height: padded.info.height, channels: 4 } })
    .extract({ left: box.left + ext.left, top: box.top + ext.top, width: side, height: side })
    .resize(THUMB, THUMB)
    .webp({ quality: 82, alphaQuality: 90, effort: 5 })
    .toFile(path.join(outDir, "thumb", `${id}.webp`));
  ids.push(id);
  console.log("ok", id);
}

// Bereits vorhandene Bilder dieser Version behalten (Rohordner kann auch nur neue Bilder enthalten).
const existing = fs.readdirSync(outDir).filter((f) => f.endsWith(".webp")).map((f) => f.replace(/\.webp$/, ""));
const all = [...new Set([...existing, ...ids])].sort();
fs.writeFileSync(
  "src/lib/domain/exercises/image-ids.ts",
  `// AUTOMATISCH ERZEUGT durch scripts/exercises/process-images.mts – nicht manuell bearbeiten.\n` +
    `/** Übungen mit anatomischem 3D-Bild (Start- und Endposition) unter public/exercises/<Version>/. */\n` +
    `export const EXERCISE_IMAGE_IDS: readonly string[] = ${JSON.stringify(all, null, 2)};\n`,
);
console.log(`${all.length} Bilder`);
