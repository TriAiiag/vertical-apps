"use client"

import { useCartStore, CartStore } from "../../lib/store";
import { Plus, Minus } from "lucide-react";

interface AddToCartButtonProps {
    productId: string;
    productName: string;
    individualPrice: number;
    teamPrice: number;
    unit: string;
}

export function AddToCartButton({ productId, productName, individualPrice, teamPrice, unit }: AddToCartButtonProps) {
    const items = useCartStore((state: CartStore) => state.items);
    const addItem = useCartStore((state: CartStore) => state.addItem);
    const updateQuantity = useCartStore((state: CartStore) => state.updateQuantity);
    const removeItem = useCartStore((state: CartStore) => state.removeItem);

    // Check if item is already in cart
    const cartItem = items.find(i => i.id === productId);
    const quantity = cartItem ? cartItem.quantity : 0;

    // Determine fractional step based on unit type
    const step = (unit.toLowerCase() === 'kg') ? 0.25 : 1;

    const handleInitialAdd = () => {
        addItem({ id: productId, name: productName, individualPrice, teamPrice, unit });
    };

    if (quantity > 0) {
        return (
            <div className="w-full py-2.5 rounded-full font-semibold text-base flex justify-between items-center px-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shadow-inner backdrop-blur-md">
                <button
                    onClick={() => quantity <= step ? removeItem(productId) : updateQuantity(productId, quantity - step)}
                    className="p-1.5 hover:bg-emerald-500/20 rounded-full transition-colors active:scale-95"
                >
                    <Minus size={18} />
                </button>
                <span className="font-bold tracking-wider">{quantity} {unit}</span>
                <button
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
            onClick={handleInitialAdd}
            className="w-full py-3.5 rounded-full font-semibold text-base transition-all duration-300 ring-1 flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-[0_0_20px_-5px_rgba(16,185,129,0.4)] hover:scale-[1.02] ring-emerald-400/30 active:scale-95"
        >
            Add to Cart
        </button>
    );
}
