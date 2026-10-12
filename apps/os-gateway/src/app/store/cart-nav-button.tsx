"use client"

import { ShoppingCart } from "lucide-react";
import { useCartStore, CartItem } from "../../lib/store";

export function CartNavButton() {
    const toggleCart = useCartStore((state: { toggleCart: () => void }) => state.toggleCart);
    const items = useCartStore((state: { items: CartItem[] }) => state.items);

    // Truth Pass Batch C (issue #103): the header badge renders the RUNNING
    // RUPEE TOTAL with an explicit ₹ prefix — never a bare number that could
    // read as an item count (Antigravity's Batch C amendment, accepted).
    // The bottom-nav badge keeps the item count; two badges, two symbols,
    // zero ambiguity. Doubles as a ₹100-minimum progress meter.
    const totalRupees = Math.round(
        items.reduce((sum: number, item: CartItem) => sum + item.individualPrice * item.quantity, 0) / 100
    );
    const itemCount = items.length;

    return (
        <button
            onClick={toggleCart}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 backdrop-blur-xl rounded-full transition-all relative group"
        >
            <ShoppingCart size={16} className="text-neutral-300 group-hover:text-white transition-colors" />
            <span data-testid="cart-count" className="text-sm font-medium text-neutral-300 group-hover:text-white tracking-wide transition-colors">
                {itemCount > 0 ? `₹${totalRupees}` : 'Cart'}
            </span>

            {/* Animated ping dot if items exist */}
            {itemCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.8)]"></span>
                </span>
            )}
        </button>
    );
}
