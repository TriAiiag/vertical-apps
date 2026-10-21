"use client"

import { useCartStore, CartStore, defaultQuantityFor } from "../../lib/store";
import { Plus, Minus } from "lucide-react";
import { formatMeasureQuantity } from "@jayeone/shared-logic";

interface AddToCartButtonProps {
    productId: string;
    productName: string;
    individualPrice: number;
    teamPrice: number;
    unit: string;
    category?: string | null;
}

export function AddToCartButton({ productId, productName, individualPrice, teamPrice, unit, category }: AddToCartButtonProps) {
    const items = useCartStore((state: CartStore) => state.items);
    const addItem = useCartStore((state: CartStore) => state.addItem);
    const updateQuantity = useCartStore((state: CartStore) => state.updateQuantity);
    const removeItem = useCartStore((state: CartStore) => state.removeItem);

    // Check if item is already in cart
    const cartItem = items.find(i => i.id === productId);
    const quantity = cartItem ? cartItem.quantity : 0;

    // Fine-tune step: 0.25 for kg SKUs (buyers can still dial down to పావు
    // కిలో), 1 otherwise. The FIRST add uses the per-SKU santha default
    // (defaultQuantityFor — 1kg tomato, ½kg bhindi, 1 katta greens...).
    const step = (unit.toLowerCase() === 'kg') ? 0.25 : 1;
    const defaultQty = defaultQuantityFor(category, productName, unit);

    const handleInitialAdd = () => {
        addItem({ id: productId, name: productName, individualPrice, teamPrice, unit, category });
    };

    if (quantity > 0) {
        return (
            <div className="w-full py-2.5 rounded-full font-semibold text-base flex justify-between items-center px-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shadow-inner backdrop-blur-md">
                <button
                    aria-label={`Decrease ${productName} quantity`}
                    onClick={() => quantity <= step ? removeItem(productId) : updateQuantity(productId, quantity - step)}
                    className="p-1.5 hover:bg-emerald-500/20 rounded-full transition-colors active:scale-95"
                >
                    <Minus size={18} />
                </button>
                <span className="font-bold tracking-wider">{formatMeasureQuantity(quantity, unit)}</span>
                <button
                    aria-label={`Increase ${productName} quantity`}
                    onClick={() => updateQuantity(productId, quantity + step)}
                    className="p-1.5 hover:bg-emerald-500/20 rounded-full transition-colors active:scale-95"
                >
                    <Plus size={18} />
                </button>
            </div>
        );
    }

    return (
        <button
            data-testid="add-to-cart"
            aria-label={`Add ${productName} to cart`}
            onClick={handleInitialAdd}
            className="w-full py-3.5 rounded-full font-semibold text-base transition-all duration-300 ring-1 flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-[0_0_20px_-5px_rgba(16,185,129,0.4)] hover:scale-[1.02] ring-emerald-400/30 active:scale-95"
        >
            Add {defaultQty} {unit}
        </button>
    );
}
