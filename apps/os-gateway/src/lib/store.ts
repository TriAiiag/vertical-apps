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

            addItem: (newItem: Omit<CartItem, 'quantity'>) => set((state: CartStore) => {
                const existingItem = state.items.find((item: CartItem) => item.id === newItem.id);
                const step = (newItem.unit.toLowerCase() === 'kg') ? 0.25 : 1;

                if (existingItem) {
                    return {
                        items: state.items.map((item: CartItem) =>
                            item.id === newItem.id ? { ...item, quantity: item.quantity + step } : item
                        ),
                    };
                }
                return { items: [...state.items, { ...newItem, quantity: step }] };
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
                    return total + (price * item.quantity);
                }, 0);
            },
        }),
        {
            name: 'jayeone-cart',
            partialize: (state: CartStore) => ({ items: state.items }),
        }
    )
);
