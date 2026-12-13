import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Zweispaltige Schnellzugriffe unter der Seitenüberschrift (wie auf „Training“).
 * Kinder sind Links oder Buttons mit Symbol und Text.
 */
export function QuickLinks({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "mb-5 grid grid-cols-2 gap-x-2 gap-y-1 text-[14px] font-semibold leading-tight text-muted [&>a]:flex [&>a]:min-h-12 [&>a]:items-center [&>a]:gap-2 [&>a]:rounded-xl [&>a]:px-1 [&>a:hover]:bg-bg [&_svg]:shrink-0",
        className,
      )}
    >
      {children}
    </div>
  );
}
