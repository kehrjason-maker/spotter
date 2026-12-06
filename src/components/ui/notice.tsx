import { cn } from "@/lib/cn";
import type { ReactNode } from "react";

export function Notice({ tone = "neutral", children, className }: { tone?: "neutral" | "warning" | "danger" | "success"; children: ReactNode; className?: string }) {
  const tones = {
    neutral: "bg-surface-2 text-text",
    warning: "bg-warning-soft text-text",
    danger: "bg-danger-soft text-danger",
    success: "bg-primary-soft text-text",
  } as const;
  return <div className={cn("rounded-xl px-3.5 py-3 text-sm", tones[tone], className)}>{children}</div>;
}
