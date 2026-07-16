"use client";
/**
 * BottomNav — 5-tab bottom navigation with HERO camera button.
 * Drop into: apps/JayeoneOS-Native/components/ui/BottomNav.tsx
 *
 * Tabs: Home · Mausam · [Camera HERO] · Chaupal · Khatabook
 * Thumb-zone optimized: 72px tall, primary actions in bottom 40%.
 */
import { Home, CloudRain, Camera, MessageCircle, BookOpen } from "lucide-react";
import type { TabKey } from "../../lib/types";
import { cn } from "../../lib/utils";

interface BottomNavProps {
  active: TabKey;
  onChange: (tab: TabKey) => void;
  /** Hide the bottom nav (for modals like Camera/Remedy/Payment/GoLive) */
  hidden?: boolean;
}

const NAV_ITEMS: Array<{
  key: TabKey;
  icon: typeof Home;
  label: string;
  isHero?: boolean;
}> = [
  { key: "home", icon: Home, label: "Home" },
  { key: "mausam", icon: CloudRain, label: "Mausam" },
  { key: "camera", icon: Camera, label: "", isHero: true },
  { key: "chaupal", icon: MessageCircle, label: "Chaupal" },
  { key: "khatabook", icon: BookOpen, label: "Khatabook" },
];

export function BottomNav({ active, onChange, hidden = false }: BottomNavProps) {
  if (hidden) return null;

  return (
    <nav
      aria-label="Primary"
      className="bottom-nav"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = active === item.key;

        if (item.isHero) {
          return (
            <button
              key={item.key}
              onClick={() => onChange(item.key)}
              aria-label="Check Crop"
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex h-14 w-14 items-center justify-center self-center rounded-full bg-gradient-to-br from-emerald to-emerald-dark text-white shadow-[0_6px_16px_rgba(12,107,58,0.35)]",
                "-mt-7 flex-shrink-0"
              )}
            >
              <Icon className="h-6 w-6" strokeWidth={2.5} />
            </button>
          );
        }

        return (
          <button
            key={item.key}
            onClick={() => onChange(item.key)}
            aria-label={item.label}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 px-1.5 py-1",
              isActive ? "text-emerald" : "text-ink-muted"
            )}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.5 : 2} />
            <span className="text-[9px] font-bold">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
