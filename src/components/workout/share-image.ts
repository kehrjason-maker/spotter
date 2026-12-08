/**
 * Zeichnet das Trainingsbild im Story-Format (1080 × 1920) mit Canvas im Browser.
 * Kein Server, keine Uploads: das Bild entsteht auf dem Gerät und geht nur dorthin,
 * wohin der Nutzer es selbst teilt.
 */
import { BRAND } from "@/config/brand";
import type { ShareCard } from "@/lib/domain/workout/share-card";

export const SHARE_IMAGE_WIDTH = 1080;
export const SHARE_IMAGE_HEIGHT = 1920;

const C = {
  bg: BRAND.colors.background,
  surface: BRAND.colors.surface,
  surface2: "#252a26",
  text: "#f5f5f5",
  muted: "#9ca3af",
  primary: BRAND.colors.primary,
};

const PAD = 88;
/** Instagram-Stories überdecken oben und unten Bereiche; Inhalte bleiben dazwischen. */
const SAFE_TOP = 180;
const SAFE_BOTTOM = SHARE_IMAGE_HEIGHT - 200;

function fontFamily(): string {
  const f = typeof document !== "undefined" ? getComputedStyle(document.body).fontFamily : "";
  return f || "system-ui, sans-serif";
}

async function ensureFonts(family: string) {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all(["400", "600", "700"].map((w) => document.fonts.load(`${w} 48px ${family}`).catch(() => [])));
  await document.fonts.ready;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Bricht in höchstens `maxLines` Zeilen um, die letzte wird bei Bedarf gekürzt. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= max || !line) {
      line = next;
      continue;
    }
    if (lines.length === maxLines - 1) {
      line = `${line} ${words.slice(i).join(" ")}`;
      break;
    }
    lines.push(line);
    line = words[i];
  }
  lines.push(line);
  return lines.map((l, i) => (i === lines.length - 1 ? ellipsize(ctx, l, max) : l));
}

function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const s = size / 64;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = C.primary;
  roundRect(ctx, 8, 14, 7, 18, 2.5);
  roundRect(ctx, 49, 14, 7, 18, 2.5);
  roundRect(ctx, 15, 20.5, 34, 5, 2.5);
  ctx.strokeStyle = C.primary;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(17, 50);
  ctx.lineTo(32, 35);
  ctx.lineTo(47, 50);
  ctx.stroke();
  ctx.restore();
}

export function drawShareCard(ctx: CanvasRenderingContext2D, card: ShareCard, family: string) {
  const W = SHARE_IMAGE_WIDTH;
  const H = SHARE_IMAGE_HEIGHT;
  const inner = W - PAD * 2;
  const font = (weight: number, size: number) => `${weight} ${size}px ${family}`;

  // Hintergrund: Anthrazit mit dezentem grünem Schein oben.
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, 120, 0, W * 0.85, 120, 1100);
  glow.addColorStop(0, "rgba(101, 201, 107, 0.22)");
  glow.addColorStop(1, "rgba(101, 201, 107, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  let y = SAFE_TOP;

  // Marke
  drawMark(ctx, PAD - 6, y, 76);
  ctx.fillStyle = C.text;
  ctx.font = font(600, 52);
  ctx.fillText(BRAND.name.toLowerCase(), PAD + 84, y + 56);
  y += 76 + 56;

  // Datum + Titel
  if (card.dateLabel) {
    ctx.fillStyle = C.muted;
    ctx.font = font(400, 36);
    ctx.fillText(card.dateLabel, PAD, y + 36);
    y += 36 + 24;
  }
  ctx.fillStyle = C.text;
  ctx.font = font(700, 84);
  for (const line of wrap(ctx, card.title, inner, 2)) {
    y += 84;
    ctx.fillText(line, PAD, y);
    y += 12;
  }
  y += 40;

  // Hauptzahl
  if (card.hero) {
    ctx.font = font(700, 184);
    ctx.fillStyle = C.primary;
    const valueW = ctx.measureText(card.hero.value).width;
    ctx.fillText(card.hero.value, PAD - 6, y + 160);
    ctx.font = font(600, 64);
    ctx.fillText(card.hero.unit, PAD + valueW + 14, y + 160);
    y += 160 + 56;
    ctx.fillStyle = C.muted;
    ctx.font = font(400, 40);
    ctx.fillText(card.hero.label, PAD, y);
    y += 56;
  }

  // Kennzahlen
  const gap = 24;
  const n = card.stats.length;
  const tileW = (inner - gap * (n - 1)) / n;
  const tileH = 176;
  card.stats.forEach((s, i) => {
    const x = PAD + i * (tileW + gap);
    ctx.fillStyle = C.surface;
    roundRect(ctx, x, y, tileW, tileH, 32);
    ctx.fillStyle = C.muted;
    ctx.font = font(400, 32);
    ctx.fillText(s.label, x + 32, y + 62);
    ctx.fillStyle = C.text;
    let size = 64;
    ctx.font = font(700, size);
    while (ctx.measureText(s.value).width > tileW - 64 && size > 36) ctx.font = font(700, (size -= 4));
    ctx.fillText(s.value, x + 32, y + 136);
  });
  y += tileH + 28;

  // Rekorde
  if (card.records > 0) {
    const label = card.records === 1 ? "1 neuer Rekord" : `${card.records} neue Rekorde`;
    ctx.font = font(600, 36);
    const w = ctx.measureText(label).width + 48 + 40;
    ctx.fillStyle = "rgba(101, 201, 107, 0.16)";
    roundRect(ctx, PAD, y, w, 72, 36);
    ctx.fillStyle = C.primary;
    ctx.beginPath();
    ctx.arc(PAD + 40, y + 36, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText(label, PAD + 64, y + 49);
    y += 72 + 28;
  }

  // Übungen (eine Zeile je Übung: Name links, bester Satz rechts), so viele wie Platz haben.
  const footerY = SAFE_BOTTOM;
  const rowH = 80;
  const listTop = y;
  const cardPad = 28;
  const room = Math.max(0, Math.floor((footerY - 72 - listTop - cardPad * 2) / rowH));
  let shown = card.exercises.slice(0, room);
  let more = card.moreExercises + (card.exercises.length - shown.length);
  if (more > 0 && shown.length === room && room > 0) {
    shown = shown.slice(0, room - 1);
    more += 1;
  }
  const rows = shown.length + (more > 0 ? 1 : 0);
  if (rows > 0) {
    ctx.fillStyle = C.surface;
    roundRect(ctx, PAD, listTop, inner, rows * rowH + cardPad * 2, 32);
    const left = PAD + 36;
    const right = PAD + inner - 36;
    let ry = listTop + cardPad;
    shown.forEach((e, i) => {
      if (i > 0) {
        ctx.fillStyle = C.surface2;
        ctx.fillRect(left, ry, right - left, 2);
      }
      ctx.font = font(400, 32);
      const detail = ellipsize(ctx, e.detail, (right - left) * 0.5);
      const detailW = ctx.measureText(detail).width;
      ctx.fillStyle = C.muted;
      ctx.textAlign = "right";
      ctx.fillText(detail, right, ry + 52);
      ctx.textAlign = "left";
      ctx.fillStyle = C.text;
      ctx.font = font(600, 36);
      ctx.fillText(ellipsize(ctx, e.name, right - left - detailW - 28), left, ry + 52);
      ry += rowH;
    });
    if (more > 0) {
      if (shown.length) {
        ctx.fillStyle = C.surface2;
        ctx.fillRect(left, ry, right - left, 2);
      }
      ctx.fillStyle = C.muted;
      ctx.font = font(400, 32);
      ctx.fillText(more === 1 ? "+ 1 weitere Übung" : `+ ${more} weitere Übungen`, left, ry + 52);
    }
  }

  // Fußzeile
  ctx.textAlign = "center";
  ctx.fillStyle = C.muted;
  ctx.font = font(400, 32);
  ctx.fillText(`Getrackt mit ${BRAND.name}`, W / 2, footerY + 20);
  ctx.textAlign = "left";
}

export async function renderShareImage(card: ShareCard): Promise<Blob> {
  const family = fontFamily();
  await ensureFonts(family);
  const canvas = document.createElement("canvas");
  canvas.width = SHARE_IMAGE_WIDTH;
  canvas.height = SHARE_IMAGE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas nicht verfügbar");
  drawShareCard(ctx, card, family);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Bild konnte nicht erstellt werden"))), "image/png"));
}
