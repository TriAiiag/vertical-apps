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

export interface CartStore {
    items: CartItem[];
    isOpen: boolean;
    addItem: (item: Omit<CartItem, 'quantity'>) => void;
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

            addItem: (newItem) => set((state) => {
                const existingItem = state.items.find((item) => item.id === newItem.id);
                const step = (newItem.unit.toLowerCase() === 'kg') ? 0.25 : 1;

                if (existingItem) {
                    return {
                        items: state.items.map((item) =>
                            item.id === newItem.id ? { ...item, quantity: item.quantity + step } : item
                        ),
                    };
                }
                return { items: [...state.items, { ...newItem, quantity: step }] };
            }),

            removeItem: (id) => set((state) => ({
                items: state.items.filter((item) => item.id !== id),
            })),

            updateQuantity: (id, quantity) => set((state) => ({
                items: state.items.map((item) =>
                    item.id === id ? { ...item, quantity: Math.max(0, quantity) } : item
                ).filter(item => item.quantity > 0),
            })),

            clearCart: () => set({ items: [] }),

            toggleCart: () => set((state) => ({ isOpen: !state.isOpen })),

            getTotal: (isTeam = false) => {
                return get().items.reduce((total, item) => {
                    const price = isTeam ? item.teamPrice : item.individualPrice;
                    return total + (price * item.quantity);
                }, 0);
            },
        }),
        {
            name: 'jayeone-cart',
            partialize: (state) => ({ items: state.items }), // Only persist items, not isOpen
        }
    )
);
