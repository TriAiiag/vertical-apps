import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CartItem {
    id: string;
    name: string;
    individualPrice: number;
    teamPrice: number;
    unit: string;
    quantity: number;
}

/**
 * Per-SKU default add quantity — the santha-native basket unit
 * (Truth Pass Batch C, issue #103).
 *
 * The old default was 0.25kg for every kg SKU, so a single tap on a ₹45/kg
 * tomato landed a ₹11 cart under the ₹100 checkout floor — the "minimum
 * order trap". Defaults now follow how a Telugu household actually buys:
 * tomatoes by the kilo, bhindi by the half-kilo, greens by the katta
 * (bundle), drumstick by the పావు-కిలో, masalas by the 250g.
 */
export function defaultQuantityFor(category?: string | null, name?: string | null, unit?: string | null): number {
    const cat = (category ?? '').toLowerCase();
    const n = (name ?? '').toLowerCase();
    // C-B2 (r195): fractional defaults are only meaningful for kg SKUs.
    // A 0.25 default on a bunch/piece/packet SKU with step 1 lands on
    // 0.25 -> 1.25 -> 2.25 ... which the integer-unit rule rejects —
    // making the SKU unpurchasable and unrepairable by the stepper.
    const isKg = (unit ?? '').toLowerCase() === 'kg';
    if (n.includes('spinach') || n.includes('palak') || n.includes('gongura')
        || n.includes('coriander') || n.includes('methi') || n.includes('sorrel')) return 1; // greens: 1 katta (bunch) either way
    if (n.includes('drumstick') || n.includes('munagakaya') || n.includes('moringa')) return isKg ? 0.25 : 1; // పావు కిలో (kg only)
    if (n.includes('bhindi') || n.includes('okra')) return isKg ? 0.5 : 1;                               // అర కిలో (kg only)
    if (n.includes('tomato') || n.includes('tamata')) return 1;                                         // 1 kg staple
    if (cat.includes('fruit')) return 1;
    if (cat.includes('spice') || cat.includes('masala')) return isKg ? 0.25 : 1;                        // 250g (kg only)
    if (isKg) return 1;                                                                                 // whole kilo, not పావు
    return 1;
}

export interface CartStore {
    items: CartItem[];
    isOpen: boolean;
    addItem: (item: Omit<CartItem, 'quantity'> & { category?: string | null }) => void;
    removeItem: (id: string) => void;
    updateQuantity: (id: string, quantity: number) => void;
    clearCart: () => void;
    toggleCart: () => void;
    getTotal: (isTeam?: boolean) => number;
}

export const useCartStore = create<CartStore>()(
    persist(
        (set, get) => ({
            items: [],
            isOpen: false,

            addItem: (newItem: Omit<CartItem, 'quantity'> & { category?: string | null }) => set((state: CartStore) => {
                const existingItem = state.items.find((item: CartItem) => item.id === newItem.id);
                // Truth Pass Batch C: per-SKU default quantity (see
                // defaultQuantityFor). The stepper step stays 0.25kg for kg
                // SKUs so buyers can still fine-tune downward.
                const step = (newItem.unit.toLowerCase() === 'kg') ? 0.25 : 1;

                if (existingItem) {
                    return {
                        items: state.items.map((item: CartItem) =>
                            item.id === newItem.id ? { ...item, quantity: item.quantity + step } : item
                        ),
                    };
                }
                const defaultQty = defaultQuantityFor(newItem.category, newItem.name, newItem.unit);
                return { items: [...state.items, { ...newItem, quantity: defaultQty }] };
            }),

            removeItem: (id: string) => set((state: CartStore) => ({
                items: state.items.filter((item: CartItem) => item.id !== id),
            })),

            updateQuantity: (id: string, quantity: number) => set((state: CartStore) => ({
                items: state.items.map((item: CartItem) =>
                    item.id === id ? { ...item, quantity: Math.max(0, quantity) } : item
                ).filter((item: CartItem) => item.quantity > 0),
            })),

            clearCart: () => set({ items: [] }),

            toggleCart: () => set((state: CartStore) => ({ isOpen: !state.isOpen })),

            getTotal: (isTeam = false) => {
                return get().items.reduce((total: number, item: CartItem) => {
                    const price = isTeam ? item.teamPrice : item.individualPrice;
                    // P0-1: Per-line integer paise rounding matching server PriceResolver
                    return total + Math.round(price * item.quantity);
                }, 0);
            },
        }),
        {
            name: 'jayeone-cart',
            partialize: (state: CartStore) => ({ items: state.items }),
        }
    )
);
