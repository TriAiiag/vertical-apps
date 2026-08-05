"use client"

import { Heart } from "lucide-react";
import { useState, useEffect } from "react";
import toast from "react-hot-toast";

interface Props {
    productId: string;
    productName: string;
    className?: string;
}

function getCustomerPhone(): string {
    if (typeof window === 'undefined') return '';
    return localStorage.getItem('jayeone-customer-phone') || '';
}

export function WishlistButton({ productId, productName, className = "" }: Props) {
    const [isWished, setIsWished] = useState(false);
    const [animate, setAnimate] = useState(false);

    useEffect(() => {
        const phone = getCustomerPhone();
        if (!phone) return;
        
        fetch(`/api/wishlist?phone=${phone}`)
            .then(res => res.json())
            .then(data => {
                if (data.wishlists?.includes(productId)) {
                    setIsWished(true);
                }
            })
            .catch(console.error);
    }, [productId]);

    const handleToggle = async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        
        const phone = getCustomerPhone();
        if (!phone) {
            toast.error("Please enter your phone number during checkout first to use the wishlist.");
            return;
        }

        const action = isWished ? 'remove' : 'add';
        
        // Optimistic update
        setIsWished(!isWished);
        if (!isWished) {
            setAnimate(true);
            setTimeout(() => setAnimate(false), 600);
        }

        try {
            await fetch('/api/wishlist', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone, productId, action })
            });
        } catch (err) {
            console.error("Failed to update wishlist", err);
            // Revert on error
            setIsWished(isWished);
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
