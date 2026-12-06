import { BRAND } from "@/config/brand";
import { cn } from "@/lib/cn";

/** Bildmarke: Hantelstange, getragen von einem Aufwärtspfeil (Unterstützung + Fortschritt). */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("text-primary", className)} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <rect x="8" y="14" width="7" height="18" rx="2.5" fill="currentColor" />
      <rect x="49" y="14" width="7" height="18" rx="2.5" fill="currentColor" />
      <rect x="15" y="20.5" width="34" height="5" rx="2.5" fill="currentColor" />
      <path d="M17 50 L32 35 L47 50" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark className="h-[1.35em] w-[1.35em]" />
      <span className="lowercase">{BRAND.name}</span>
    </span>
  );
}
