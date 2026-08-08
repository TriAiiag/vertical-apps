"use client"

import { Home, Store, ShoppingCart, User, BookOpen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCartStore, CartStore } from "../lib/store";

const NAV_ITEMS = [
    { href: "/store", icon: Home, label: "Home" },
    { href: "/journal", icon: BookOpen, label: "Journal" },
    { href: "#cart", icon: ShoppingCart, label: "Cart", isCart: true },
    { href: "/account", icon: User, label: "Account" },
];

export function BottomNav() {
    const pathname = usePathname();
    if (pathname?.startsWith('/admin')) return null;
    const toggleCart = useCartStore((s: CartStore) => s.toggleCart);
    const itemCount = useCartStore((s: CartStore) => s.items.length);

    return (
        <nav className="fixed bottom-0 left-0 right-0 z-[45] bg-neutral-950/80 backdrop-blur-2xl border-t border-white/10 px-2 pb-[env(safe-area-inset-bottom)] sm:hidden">
            <div className="flex justify-around items-center h-16">
                {NAV_ITEMS.map((item) => {
                    const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                    const Icon = item.icon;

                    if (item.isCart) {
                        return (
                            <button
                                key="cart"
                                onClick={toggleCart}
                                className="flex flex-col items-center gap-0.5 relative"
                            >
                                <div className="relative">
                                    <Icon size={22} className={itemCount > 0 ? "text-emerald-400" : "text-neutral-500"} />
                                    {itemCount > 0 && (
                                        <span className="absolute -top-1.5 -right-2 w-4 h-4 rounded-full bg-emerald-500 text-black text-[9px] font-bold flex items-center justify-center">
                                            {itemCount}
                                        </span>
                                    )}
                                </div>
                                <span className={`text-[10px] font-medium ${itemCount > 0 ? 'text-emerald-400' : 'text-neutral-500'}`}>
                                    {item.label}
                                </span>
                            </button>
                        );
                    }

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            className="flex flex-col items-center gap-0.5"
                        >
                            <Icon size={22} className={isActive ? "text-emerald-400" : "text-neutral-500"} />
                            <span className={`text-[10px] font-medium ${isActive ? 'text-emerald-400' : 'text-neutral-500'}`}>
                                {item.label}
                            </span>
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
}
