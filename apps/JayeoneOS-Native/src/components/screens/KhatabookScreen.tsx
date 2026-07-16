"use client";
/**
 * KhatabookScreen — True P&L Ledger + Pickup List (Tab: 🌾)
 * Drop into: apps/JayeoneOS-Native/components/screens/KhatabookScreen.tsx
 *
 * Shows:
 *   - Today's earned + week total (emerald gradient card)
 *   - True P&L calculator (Gross - Labor - Fuel - Inputs = Net)
 *   - Payout status (UPI green + escrow amber)
 *   - Today's pickup list (with mark-packed buttons)
 *   - Download PDF statement
 */
import { FileText, Plus } from "lucide-react";
import { PhoneShell, StatusBar, PhoneBody } from "../ui/PhoneShell";
import { AppHeader } from "../ui/AppHeader";
import { BottomNav } from "../ui/BottomNav";
import { FloatingMic } from "../ui/FloatingMic";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import type {
  Cluster,
  Farmer,
  LedgerEntry,
  Order,
  Payout,
  TabKey,
} from "../../lib/types";
import { cn, cropEmoji, formatINR, formatINRCompact } from "../../lib/utils";

interface KhatabookScreenProps {
  farmer: Farmer;
  cluster: Cluster;
  ledger: LedgerEntry[];
  orders: Order[];
  payouts: Payout[];
  onNavigate: (tab: TabKey) => void;
  onMarkPacked?: (orderId: string) => void;
  onDownloadPdf?: () => void;
  onAddLabor?: () => void;
  onAddFuel?: () => void;
}

export function KhatabookScreen({
  farmer,
  cluster,
  ledger,
  orders,
  payouts,
  onNavigate,
  onMarkPacked,
  onDownloadPdf,
  onAddLabor,
  onAddFuel,
}: KhatabookScreenProps) {
  // Compute True P&L
  const revenue = ledger
    .filter((e) => e.type === "revenue")
    .reduce((s, e) => s + e.amount, 0);
  const labor = ledger
    .filter((e) => e.type === "labor")
    .reduce((s, e) => s + e.amount, 0);
  const fuel = ledger
    .filter((e) => e.type === "fuel")
    .reduce((s, e) => s + e.amount, 0);
  const inputs = ledger
    .filter((e) => e.type === "input")
    .reduce((s, e) => s + e.amount, 0);
  const netProfit = revenue - labor - fuel - inputs;

  // Payout status
  const upiCredited = payouts
    .filter((p) => p.type === "instant_upi" && p.status === "success")
    .reduce((s, p) => s + p.amount, 0);
  const escrowHeld = payouts
    .filter((p) => p.status === "held")
    .reduce((s, p) => s + p.amount, 0);

  return (
    <PhoneShell>
      <StatusBar />
      <AppHeader
        farmer={farmer}
        cluster={cluster}
        avatarEmoji="🌾"
        hideWeather
      />
      <PhoneBody>
        {/* Today's earned hero card */}
        <div className="mb-2.5 rounded-card border-none bg-gradient-to-br from-emerald to-emerald-dark p-3 text-white shadow-card-hero">
          <div className="mb-1 text-[10px] opacity-85">💰 Today&apos;s Earned</div>
          <div className="font-mono text-2xl font-extrabold">{formatINR(3450)}</div>
          <div className="mt-1.5 text-[10px] opacity-85">
            📅 This Week: {formatINRCompact(18200)}
          </div>
        </div>

        {/* True P&L Calculator */}
        <Card>
          <div className="mb-2 text-[10px] font-extrabold text-ink">
            🌾 True Harvest Profit Calculator
          </div>
          <div className="pnl-row positive">
            <span className="label">📈 Gross Harvest Revenue</span>
            <span className="amount font-mono">+ {formatINR(revenue)}</span>
          </div>
          <div className="pnl-row negative">
            <span className="label">
              👷 Labor (6 workers × 3 days)
              <button
                onClick={onAddLabor}
                className="ml-1 text-[9px] font-bold text-emerald"
              >
                + Add
              </button>
            </span>
            <span className="amount font-mono">− {formatINR(labor)}</span>
          </div>
          <div className="pnl-row negative">
            <span className="label">
              🚜 Vehicle / Fuel / Tractor
              <button
                onClick={onAddFuel}
                className="ml-1 text-[9px] font-bold text-emerald"
              >
                + Add
              </button>
            </span>
            <span className="amount font-mono">− {formatINR(fuel)}</span>
          </div>
          <div className="pnl-row negative">
            <span className="label">🌱 Organic Inputs (Neem/Bio)</span>
            <span className="amount font-mono">− {formatINR(inputs)}</span>
          </div>
          <div className="pnl-row total">
            <span className="label">💰 NET POCKET PROFIT</span>
            <span className="amount font-mono">= {formatINR(netProfit)}</span>
          </div>
        </Card>

        {/* Payout status */}
        <Card>
          <div className="mb-1 text-[10px] text-ink-muted">⚡ Payout Status</div>
          <div className="flex gap-3 border-t border-border pt-2">
            <div className="flex-1">
              <div className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-full bg-emerald" />
                <span className="text-[9px] text-ink-muted">Credited UPI</span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] font-bold text-ink">
                {formatINR(upiCredited)}
              </div>
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-full bg-amber" />
                <span className="text-[9px] text-ink-muted">In Cluster Escrow</span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] font-bold text-ink">
                {formatINR(escrowHeld)}
              </div>
            </div>
          </div>
        </Card>

        {/* Today's pickup list */}
        <Card>
          <div className="mb-2 text-[10px] font-extrabold text-ink">
            📦 Today&apos;s Pickup List (Pack by 4:00 PM)
          </div>
          {orders.map((order) => (
            <div
              key={order.id}
              className="mb-2 flex items-center gap-2.5 rounded-[10px] border border-border bg-white p-2.5 last:mb-0"
            >
              <span className="text-2xl">{cropEmoji(order.crop)}</span>
              <div className="flex-1">
                <div className="text-[12px] font-bold text-ink">{order.crop}</div>
                <div className="text-[10px] text-ink-muted">
                  {order.qtyKg} kg needed today
                </div>
              </div>
              <button
                onClick={() => onMarkPacked?.(order.id)}
                className={cn(
                  "rounded-lg px-2.5 py-1.5 text-[10px] font-bold",
                  order.status === "pending"
                    ? "bg-emerald text-white"
                    : "bg-amber text-white"
                )}
              >
                {order.status === "pending" ? "✓ Packed" : "🟡 Harvesting"}
              </button>
            </div>
          ))}
        </Card>

        <Button variant="ghost" block onClick={onDownloadPdf}>
          <FileText className="h-3 w-3" /> Download Khatabook PDF (Loan/Insurance)
        </Button>
      </PhoneBody>

      <FloatingMic onPress={() => console.log("mic pressed")} />
      <BottomNav active="khatabook" onChange={onNavigate} />
    </PhoneShell>
  );
}
