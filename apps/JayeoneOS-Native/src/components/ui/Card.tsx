"use client";
/**
 * Card primitives — Card, CardHero, CardBanner.
 * Drop into: apps/JayeoneOS-Native/components/ui/Card.tsx
 */
import { type ReactNode } from "react";
import { cn } from "../../lib/utils";

interface CardProps {
  children: ReactNode;
  className?: string;
  tight?: boolean;
  onClick?: () => void;
}

export function Card({ children, className, tight = false, onClick }: CardProps) {
  return (
    <div
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      className={cn("card", tight && "card-tight", className)}
    >
      {children}
    </div>
  );
}

interface CardHeroProps {
  label?: string;
  title: string;
  titleTelugu?: string;
  cta?: ReactNode;
  icon?: string;
  className?: string;
}

export function CardHero({
  label,
  title,
  titleTelugu,
  cta,
  icon = "🌿",
  className,
}: CardHeroProps) {
  return (
    <div className={cn("card-hero", className)}>
      <span
        aria-hidden
        className="absolute -right-2.5 -top-2.5 text-[80px] opacity-[0.12]"
      >
        {icon}
      </span>
      {label && (
        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-[1.5px] opacity-85">
          {label}
        </div>
      )}
      <div className="mb-1 text-[18px] font-extrabold leading-tight">{title}</div>
      {titleTelugu && (
        <div className="mb-3 font-telugu text-[13px] opacity-90">{titleTelugu}</div>
      )}
      {cta}
    </div>
  );
}

interface CardBannerProps {
  icon?: string;
  title: string;
  children: ReactNode;
  variant?: "amber" | "red" | "emerald";
}

export function CardBanner({
  icon = "🌧️",
  title,
  children,
  variant = "amber",
}: CardBannerProps) {
  const variants = {
    amber: "border-[#F5E1A4] border-l-amber from-amber-light to-[#FFF8E1] text-ink",
    red: "border-[#F5B7B1] border-l-alert-red from-alert-redLight to-[#FFF5F4] text-[#7B241C]",
    emerald:
      "border-emerald-light border-l-emerald from-emerald-light to-[#F0F7F3] text-emerald-dark",
  };

  return (
    <div
      className={cn(
        "mb-2.5 rounded-[12px] border border-l-4 bg-gradient-to-br p-3 text-[11px] leading-[1.4]",
        variants[variant]
      )}
    >
      <div className="mb-1 flex items-center gap-2">
        <span className="text-base">{icon}</span>
        <span
          className={cn(
            "text-[11px] font-extrabold",
            variant === "amber" && "text-amber-dark",
            variant === "red" && "text-alert-red",
            variant === "emerald" && "text-emerald-dark"
          )}
        >
          {title}
        </span>
      </div>
      <div className="text-[11px]">{children}</div>
    </div>
  );
}
