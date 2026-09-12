"use client";
/**
 * VoiceCartAssistant — Telugu voice → cart wiring for the storefront.
 * M-3 (issue #44): FloatingMic + useVoiceCommand + /api/store/voice-command.
 *
 * Flow: mic tap → Web Speech (te-IN) → transcript → Gemini parse against the
 * VISIBLE catalog (product id/name/unit only — no PII) → add_item lands in
 * the existing zustand cart via addItem, the drawer opens, and the model's
 * Telugu `spoken` confirmation is shown. confirm_order from the storefront
 * opens the drawer; the drawer's own mic handles the checkout advance
 * (cart → details → handlePlaceOrder) where that state lives.
 *
 * Reuse map (skeptic Turn 3 constraints, all verified at 3ea5fce):
 * - UI: FloatingMic (ported, props-identical)
 * - Hook: useVoiceCommand (adapted from shared/_hooks/useVoiceRecognition.ts)
 * - Cart: existing useCartStore.addItem / updateQuantity / setState
 * - Parse: /api/store/voice-command (Gemini, same provider pattern as
 *   /api/companion/chat — no new deps, no new secrets)
 */
import { useEffect, useState } from "react";
import { FloatingMic } from "./floating-mic";
import { useVoiceCommand } from "./use-voice-command";
import { useCartStore } from "../../lib/store";

export interface VoiceCatalogProduct {
  id: string;
  name: string;
  unit: string;
  price_per_unit: number;
  team_price?: number | null;
}

interface VoiceCommandResult {
  action: "add_item" | "confirm_order" | "none";
  product_id: string | null;
  quantity: number | null;
  spoken: string;
}

export function VoiceCartAssistant({ products }: { products: VoiceCatalogProduct[] }) {
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Auto-dismiss the spoken confirmation after 8s so the pill never sticks.
  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(null), 8000);
    return () => clearTimeout(t);
  }, [status]);

  const handleTranscript = async (transcript: string) => {
    if (busy) return;
    setBusy(true);
    setStatus("…");
    try {
      const res = await fetch("/api/store/voice-command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript,
          catalog: products.map((p) => ({ id: p.id, name: p.name, unit: p.unit })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.result) {
        setStatus(data?.error || "Please try again.");
        return;
      }
      const parsed = data.result as VoiceCommandResult;

      if (parsed.action === "add_item" && parsed.product_id) {
        const product = products.find((p) => p.id === parsed.product_id);
        if (product) {
          addItem({
            id: product.id,
            name: product.name,
            individualPrice: product.price_per_unit,
            teamPrice: product.team_price || product.price_per_unit,
            unit: product.unit,
          });
          // Model quantity is advisory (in the product's own unit); the cart's
          // addItem applies its default step, then we set the spoken quantity
          // when the customer actually said one.
          if (typeof parsed.quantity === "number" && parsed.quantity > 0) {
            updateQuantity(product.id, parsed.quantity);
          }
          useCartStore.setState({ isOpen: true });
        }
      } else if (parsed.action === "confirm_order") {
        // Open the drawer; the drawer's mic owns the checkout advance.
        useCartStore.setState({ isOpen: true });
      }

      setStatus(parsed.spoken || null);
    } catch {
      setStatus("Voice failed — please try again.");
    } finally {
      setBusy(false);
    }
  };

  const { isRecording, startListening, stopListening, voiceError } = useVoiceCommand({
    language: "Telugu",
    onTranscript: (t) => {
      void handleTranscript(t);
    },
  });

  return (
    <>
      <div className="fixed bottom-6 right-4 z-[60]">
        <FloatingMic
          onPress={() => (isRecording ? stopListening() : startListening())}
          isRecording={isRecording}
        />
      </div>

      {(status || voiceError) && (
        <div
          data-testid="voice-cart-status"
          className="fixed bottom-22 right-4 z-[60] max-w-[280px] rounded-2xl border border-emerald-500/30 bg-neutral-950/95 px-4 py-3 text-sm text-emerald-300 shadow-xl backdrop-blur-md"
        >
          {voiceError
            ? voiceError === "voice_unsupported"
              ? "Voice needs Chrome on Android"
              : "Didn't catch that — please try again"
            : status}
        </div>
      )}
    </>
  );
}
