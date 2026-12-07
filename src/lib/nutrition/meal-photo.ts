"use client";

/**
 * Foto für die Analyse vorbereiten: richtig drehen (EXIF-Ausrichtung), verkleinern, als JPEG neu
 * kodieren. Das Neukodieren über ein Canvas entfernt alle Metadaten (GPS-Ort, Gerät, Aufnahmezeit).
 * 1280 px an der langen Kante reichen für die Erkennung und halten Übertragung und Kosten klein.
 */
export const PHOTO_MAX_EDGE = 1280;
export const PHOTO_QUALITY = 0.82;
const MAX_INPUT_BYTES = 30_000_000;

export interface PreparedPhoto {
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

export class PhotoError extends Error {}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ("createImageBitmap" in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* z. B. HEIC in Browsern ohne Unterstützung: Fallback über <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    // <img> wendet die EXIF-Ausrichtung in aktuellen Browsern automatisch an.
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new PhotoError("Dieses Bild kann nicht gelesen werden. Bitte ein JPEG- oder PNG-Foto wählen oder neu aufnehmen.");
  }
}

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (!file.type.startsWith("image/") && file.type !== "") throw new PhotoError("Bitte ein Foto auswählen.");
  if (file.size > MAX_INPUT_BYTES) throw new PhotoError("Das Foto ist zu groß.");
  const img = await decode(file);
  try {
    const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new PhotoError("Das Foto konnte nicht verarbeitet werden.");
    ctx.drawImage(img.source, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", PHOTO_QUALITY));
    if (!blob) throw new PhotoError("Das Foto konnte nicht verarbeitet werden.");
    return { blob, url: URL.createObjectURL(blob), width, height };
  } finally {
    img.close();
  }
}
