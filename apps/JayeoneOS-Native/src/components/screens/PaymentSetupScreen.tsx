"use client";
/**
 * PaymentSetupScreen — UPI + Bank KYC + Account Lock (Modal)
 * Drop into: apps/JayeoneOS-Native/components/screens/PaymentSetupScreen.tsx
 *
 * 🔐 SECURITY FIX (L-5): All default props are SYNTHETIC placeholders.
 *   Real farmer banking PII is loaded at runtime from the authenticated
 *   session — never baked into the source bundle or git history.
 */
import { useState } from "react";
import { ArrowLeft, MoreHorizontal, Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PhoneShell, StatusBar, PhoneBody } from "../ui/PhoneShell";
import { FloatingMic } from "../ui/FloatingMic";
import { Button } from "../ui/Button";
import { cn } from "../../lib/utils";

interface PaymentSetupScreenProps {
  initialUpiId?: string;
  initialAccountHolder?: string;
  initialAccountNumber?: string;
  initialIfsc?: string;
  onBack?: () => void;
  onSaveAndLock?: () => void;
}

export function PaymentSetupScreen({
  initialUpiId = "farmer.example@upi",
  initialAccountHolder = "Farmer Name",
  initialAccountNumber = "00000000000000",
  initialIfsc = "SBIN0000000",
  onBack,
  onSaveAndLock,
}: PaymentSetupScreenProps) {
  const { t } = useTranslation();
  const [upiVerified, setUpiVerified] = useState(true);
  const [ifscVerified, setIfscVerified] = useState(true);

  const maskedAccount = `••••••••••••${initialAccountNumber.slice(-4)}`;

  return (
    <PhoneShell>
      <StatusBar />
      <div className="px-4 pt-3.5">
        <div className="flex items-center justify-between">
          <button onClick={onBack} aria-label={t('common.back', 'Back')}>
            <ArrowLeft className="h-5 w-5 text-ink" />
          </button>
          <span className="text-[11px] font-bold text-ink">💳 {t('payment.setup_title', 'Payment Setup')}</span>
          <MoreHorizontal className="h-4 w-4 text-ink-muted" />
        </div>
      </div>

      <PhoneBody className="pt-0">
        {/* UPI recommended banner */}
        <div className="mb-3.5 rounded-card border border-emerald bg-emerald-light p-2.5">
          <div className="text-[10px] font-extrabold text-emerald-dark">
            ⚡ INSTANT UPI PAYOUT (RECOMMENDED)
          </div>
        </div>

        {/* UPI input */}
        <Field
          label="UPI ID / VPA"
          value={initialUpiId}
          verified={upiVerified}
          onVerify={() => setUpiVerified(true)}
          verifyLabel={upiVerified ? "✓ Verified" : "⚡ Verify"}
          helpText={
            upiVerified ? "✅ Verified UPI — your registered bank" : undefined
          }
        />

        {/* Bank transfer section */}
        <div className="my-4 rounded-card bg-cream-200 p-2.5">
          <div className="text-[10px] font-extrabold text-ink">
            🏦 Direct Bank Transfer (NEFT / IMPS)
          </div>
        </div>

        <Field label="Account Holder Name" value={initialAccountHolder} />

        <Field
          label="Account Number"
          value={maskedAccount}
          mono
        />

        <Field
          label="IFSC Code"
          value={initialIfsc}
          verified={ifscVerified}
          onVerify={() => setIfscVerified(true)}
          verifyLabel="🏦 Lookup"
          helpText={
            ifscVerified ? "✅ Verified branch" : undefined
          }
        />

        <Button variant="primary" block className="mt-4" onClick={onSaveAndLock}>
          <Lock className="h-3 w-3" /> {t('payment.save_and_lock', 'SAVE & LOCK VERIFIED ACCOUNT')}
        </Button>
        <div className="mt-1.5 text-center text-[9px] leading-[1.4] text-ink-muted">
          {t('payment.otp_required', 'Requires SMS OTP / Auth Guard')}
          <br />
          {t('payment.cooling_off_notice', 'Locked accounts cannot be changed without 24-hr cooling-off')}
        </div>
      </PhoneBody>

      <FloatingMic onPress={() => console.log("mic pressed")} />
    </PhoneShell>
  );
}

// ─── Helper: Field ─────────────────────────────────────────────────
function Field({
  label,
  value,
  verified = false,
  onVerify,
  verifyLabel,
  helpText,
  mono = false,
}: {
  label: string;
  value: string;
  verified?: boolean;
  onVerify?: () => void;
  verifyLabel?: string;
  helpText?: string;
  mono?: boolean;
}) {
  return (
    <div className="mb-3">
      <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.5px] text-ink-muted">
        {label}
      </label>
      <div
        className={cn(
          "flex items-center gap-2 rounded-[10px] border-[1.5px] bg-white px-3 py-2.5",
          verified ? "border-emerald bg-emerald-light" : "border-border"
        )}
      >
        <span
          className={cn(
            "flex-1 text-xs text-ink",
            mono && "font-mono"
          )}
        >
          {value}
        </span>
        {verifyLabel && (
          <button
            onClick={onVerify}
            className={cn(
              "rounded-lg px-2.5 py-1 text-[10px] font-bold",
              verified ? "bg-emerald text-white" : "bg-emerald-light text-emerald-dark"
            )}
          >
            {verifyLabel}
          </button>
        )}
      </div>
      {helpText && (
        <div className="mt-1 text-[9px] text-emerald">{helpText}</div>
      )}
    </div>
  );
}