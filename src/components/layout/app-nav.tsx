"use client";

import { Dumbbell, House, TrendingUp, Utensils } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/brand/logo";
import { cn } from "@/lib/cn";

export const NAV_ITEMS = [
  { href: "/today", label: "Heute", icon: House },
  { href: "/training", label: "Training", icon: Dumbbell },
  { href: "/nutrition", label: "Ernährung", icon: Utensils },
  // Coach (Phase 4) erst wieder als Tab, wenn er funktioniert; bis dahin über das Profil erreichbar.
  { href: "/progress", label: "Fortschritt", icon: TrendingUp },
] as const;

/** Liest den aktuellen Pfad – muss innerhalb einer Suspense-Grenze stehen. */
export function AppNav() {
  return <NavBody pathname={usePathname()} />;
}

/** Statische Variante ohne Hervorhebung, z. B. als Suspense-Fallback beim Prerendern. */
export function NavBody({ pathname }: { pathname: string | null }) {
  const isActive = (href: string) => pathname !== null && (pathname === href || pathname.startsWith(`${href}/`));
  return (
    <>
      {/* Mobil: Tab-Leiste unten */}
      <nav
        aria-label="Hauptnavigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-border bg-bg/95 backdrop-blur md:hidden"
      >
        <ul className="mx-auto flex h-[var(--nav-h)] max-w-lg">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <li key={href} className="flex-1">
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium",
                    active ? "text-primary" : "text-muted",
                  )}
                >
                  <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.4 : 1.9} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {/* Desktop: Seitenleiste */}
      <nav aria-label="Hauptnavigation" className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-border px-4 py-6 md:flex">
        <Link href="/today" className="mb-8 px-3">
          <Wordmark className="text-lg" />
        </Link>
        <ul className="space-y-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-lg px-3 text-[15px]",
                    active ? "bg-primary-soft font-medium text-text" : "text-muted hover:bg-surface-2 hover:text-text",
                  )}
                >
                  <Icon className={cn("h-5 w-5", active && "text-primary")} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
