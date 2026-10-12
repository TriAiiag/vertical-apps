"use client"

import { Share2 } from "lucide-react";
import { AddToCartButton } from "../add-to-cart-button";

interface Props {
    productId: string;
    productName: string;
    price: number;
    unit: string;
    stockAvailable: number;
    description: string;
    category?: string | null;
}

export function ProductDetailClient({ productId, productName, price: individualPrice, unit, stockAvailable, description, category }: Props) {
    // Phase 0a: `price` is integer paise; team discount mirrors the server's
    // PriceResolver.TEAM_DISCOUNT = 0.70 (30% off) — the old 0.8 constant
    // drifted from what the server actually charges at checkout.
    const teamPrice = Math.round(individualPrice * 0.70);

    const handleShare = async () => {
        const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
        const shareText = `🌿 Check out ${productName} from Jayeone Farms!\n₹${(individualPrice / 100).toFixed(2)}/${unit} — AI-scanned\n\n${shareUrl}`;

        // Use native share if available (mobile), else WhatsApp fallback
        if (navigator.share) {
            try {
                await navigator.share({
                    title: `${productName} — Jayeone Farms`,
                    text: `🌿 ${productName} at ₹${(individualPrice / 100).toFixed(2)}/${unit}. , Zero Middlemen.`,
                    url: shareUrl,
                });
            } catch {
                // User cancelled share
            }
        } else {
            // Desktop fallback — open WhatsApp share
            const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
            window.open(waUrl, '_blank');
        }
    };

    return (
        <div className="flex flex-col gap-3 mt-2">
            {stockAvailable > 0 ? (
                <AddToCartButton
                    productId={productId}
                    productName={productName}
                    individualPrice={individualPrice}
                    teamPrice={teamPrice}
                    unit={unit}
                />
            ) : (
                <button disabled className="w-full py-4 rounded-full font-semibold text-base bg-neutral-800 text-neutral-500 border border-neutral-700 cursor-not-allowed">
                    Notify When Available
                </button>
            )}

            {/* Share Button */}
            <button
                onClick={handleShare}
                className="w-full py-3.5 rounded-full font-semibold text-sm bg-white/[0.05] border border-white/10 text-neutral-300 hover:bg-white/[0.08] hover:text-white transition-all flex items-center justify-center gap-2 active:scale-95"
            >
                <Share2 size={16} />
                Share with Friends
            </button>
        </div>
    );
}
