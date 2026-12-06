import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Klassen zusammenführen; spätere Tailwind-Klassen überschreiben frühere (z. B. `w-full` → `w-40`). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
