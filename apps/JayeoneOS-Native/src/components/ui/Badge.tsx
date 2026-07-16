"use client";
/**
 * Badge — Inline status indicator.
 * Drop into: apps/JayeoneOS-Native/components/ui/Badge.tsx
 */
import { type ReactNode } from "react";
import { cn } from "../../lib/utils";

type BadgeVariant = "emerald" | "amber" | "red" | "gold" | "ghost";

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  emerald: "bg-emerald-light text-emerald-dark",
  amber: "bg-amber-light text-amber-dark",
  red: "bg-alert-redLight text-alert-red",
  gold: "bg-gradient-to-br from-[#FFD700] to-[#DAA520] text-[#4a3500]",
  ghost: "bg-cream-200 text-ink-muted",
};

export function Badge({ variant = "emerald", children, className }: BadgeProps) {
  return (
    <span className={cn("badge", VARIANT_CLASSES[variant], className)}>
      {children}
    </span>
  );
}

/**
 * PhytoBadge — Specialized badge for PubChem-verified remedies.
 */
export function PhytoBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-lg bg-emerald-light px-2 py-0.5 text-[9px] font-extrabold text-emerald-dark",
        className
      )}
    >
      🧪 PHYTO-VERIFIED
    </span>
  );
}

/**
 * ShieldBadge — Peer Protection (anonymized) badge for Chaupal.
 */
export function ShieldBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md bg-emerald-light px-1.5 py-0.5 text-[8px] font-bold text-emerald",
        className
      )}
    >
      🛡️ Peer Protection
    </span>
  );
}
