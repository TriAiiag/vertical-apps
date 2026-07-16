"use client"

import { Heart } from "lucide-react";
import { useState, useEffect } from "react";

interface Props {
    productId: string;
    productName: string;
    className?: string;
}

// Simple localStorage-based wishlist (will upgrade to Supabase when auth is live)
function getWishlist(): string[] {
    if (typeof window === 'undefined') return [];
    try {
        return JSON.parse(localStorage.getItem('jayeone-wishlist') || '[]');
    } catch {
        return [];
    }
}

function toggleWishlistItem(productId: string): boolean {
    const list = getWishlist();
    const index = list.indexOf(productId);
    if (index > -1) {
        list.splice(index, 1);
        localStorage.setItem('jayeone-wishlist', JSON.stringify(list));
        return false; // removed
    } else {
        list.push(productId);
        localStorage.setItem('jayeone-wishlist', JSON.stringify(list));
        return true; // added
    }
}

export function WishlistButton({ productId, productName, className = "" }: Props) {
    const [isWished, setIsWished] = useState(false);
    const [animate, setAnimate] = useState(false);

    useEffect(() => {
        setIsWished(getWishlist().includes(productId));
    }, [productId]);

    const handleToggle = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const nowWished = toggleWishlistItem(productId);
        setIsWished(nowWished);
        if (nowWished) {
            setAnimate(true);
            setTimeout(() => setAnimate(false), 600);
        }
    };

    return (
        <button
            onClick={handleToggle}
            className={`p-2 rounded-full transition-all duration-300 ${isWished
                    ? 'bg-pink-500/20 text-pink-500 border border-pink-500/30'
                    : 'bg-black/40 text-neutral-400 border border-white/10 hover:text-pink-400 hover:bg-pink-500/10'
                } ${animate ? 'scale-125' : 'scale-100'} ${className}`}
            title={isWished ? `Remove ${productName} from wishlist` : `Add ${productName} to wishlist`}
        >
            <Heart size={16} fill={isWished ? "currentColor" : "none"} />
        </button>
    );
}
