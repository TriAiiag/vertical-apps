"use client";
/**
 * PhoneShell — Outer device frame for all mobile screens.
 * Drop into: apps/JayeoneOS-Native/components/ui/PhoneShell.tsx
 *
 * Usage:
 *   <PhoneShell>
 *     <AppHeader farmer={subbaRao} />
 *     <PhoneBody>...</PhoneBody>
 *     <BottomNav active="home" onChange={...} />
 *     <FloatingMic onPress={...} />
 *   </PhoneShell>
 */
import { type ReactNode } from "react";
import { cn } from "../../lib/utils";

interface PhoneShellProps {
  children: ReactNode;
  className?: string;
  /** Hide notch (for OTP/login screens) */
  hideNotch?: boolean;
}

export function PhoneShell({
  children,
  className,
  hideNotch = false,
}: PhoneShellProps) {
  return (
    <div className={cn("phone-shell", className)}>
      {/* Status bar notch */}
      {!hideNotch && (
        <div
          aria-hidden
          className="absolute left-1/2 top-2 z-[100] h-[22px] w-[110px] -translate-x-1/2 rounded-b-[14px] bg-[#1f2937]"
        />
      )}
      {children}
    </div>
  );
}

/**
 * StatusBar — Top status bar (time + 4G + battery)
 */
export function StatusBar({ dark = false }: { dark?: boolean }) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-between px-6 pb-1 pt-3.5 text-[11px] font-bold",
        dark ? "bg-[#0a0a0a] text-white" : "text-ink"
      )}
    >
      <span>9:41</span>
      <div className="flex items-center gap-1.5 text-[10px]">
        <span>4G</span>
        <div className="relative h-[11px] w-[22px] rounded-[3px] border-[1.5px] border-current p-px">
          <span className="block h-full w-[80%] rounded-[1px] bg-emerald" />
        </div>
      </div>
    </div>
  );
}

/**
 * PhoneBody — Scrollable content area (between header and bottom nav)
 */
export function PhoneBody({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("phone-body", className)}>{children}</div>
  );
}
