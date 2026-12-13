import { BRAND } from "@/config/brand";
import { cn } from "@/lib/cn";

import Image from "next/image";

export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return <Image unoptimized src="/icons/icon-192.png" width={48} height={48} alt={title ?? ""} className={cn("rounded-[24%]", className)} />;
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark className="h-[1.75em] w-[1.75em]" />
      <span>{BRAND.name}</span>
    </span>
  );
}
