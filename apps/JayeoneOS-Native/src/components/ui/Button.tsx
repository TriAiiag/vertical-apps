"use client";
/**
 * Button — Primary action button with variants.
 * Drop into: apps/JayeoneOS-Native/components/ui/Button.tsx
 */
import { type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "../../lib/utils";

type Variant = "primary" | "gold" | "amber" | "ghost" | "danger";
type Size = "sm" | "md";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  block?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary: "bg-emerald text-white hover:bg-emerald-dark",
  gold: "bg-gold text-white hover:bg-gold-light",
  amber: "bg-amber text-white hover:bg-amber-dark",
  ghost: "border border-border bg-cream-200 text-ink hover:bg-cream-300",
  danger: "bg-alert-red text-white hover:bg-[#A93226]",
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: "px-2.5 py-1.5 text-[10px]",
  md: "px-3.5 py-2.5 text-xs",
};

export function Button({
  variant = "primary",
  size = "md",
  block = false,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "btn",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        block && "btn-block",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/**
 * ButtonGroup — Row of equal-width buttons.
 */
export function ButtonGroup({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex gap-1.5", className)}>{children}</div>
  );
}
