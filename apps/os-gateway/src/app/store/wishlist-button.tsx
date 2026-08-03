"use client"

import { Heart } from "lucide-react";
import { useState, useEffect } from "react";

interface Props {
    productId: string;
    productName: string;
    className?: string;
}

function getSessionId(): string {
    if (typeof window === 'undefined') return '';
    let sid = localStorage.getItem('jayeone-session-id');
    if (!sid) {
        sid = 'sess_' + Math.random().toString(36).substring(2, 15);
        localStorage.setItem('jayeone-session-id', sid);
    }
    return sid;
}

export function WishlistButton({ productId, productName, className = "" }: Props) {
    const [isWished, setIsWished] = useState(false);
    const [animate, setAnimate] = useState(false);

    useEffect(() => {
        const sid = getSessionId();
        if (!sid) return;
        
        fetch(`/api/wishlist?sessionId=${sid}`)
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
        
        const sid = getSessionId();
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
                body: JSON.stringify({ sessionId: sid, productId, action })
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
