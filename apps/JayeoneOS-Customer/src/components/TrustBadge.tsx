import React from 'react';
import { ShieldCheck, ShieldAlert, Star, Sprout } from 'lucide-react';

interface TrustBadgeProps {
    status: 'Verified Clean' | 'In Harvest' | 'Limited' | 'Unverified';
    score: number;
    rating?: number | null;
    reviewCount?: number;
}

export const TrustBadge: React.FC<TrustBadgeProps> = ({ status, score, rating, reviewCount }) => {
    const isVerified = status === 'Verified Clean';
    
    return (
        <div className="flex flex-wrap items-center gap-1.5">
            <div className={`px-2 py-1 rounded-lg border flex items-center gap-1.5 backdrop-blur-md ${
                isVerified 
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600' 
                : 'bg-amber-500/10 border-amber-500/20 text-amber-600'
            }`}>
                {isVerified ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
                <span className="text-[10px] font-black uppercase tracking-widest">
                    {status} {isVerified && `· ${score}%`}
                </span>
            </div>
            {rating === null || rating === undefined || reviewCount === 0 ? (
                <div className="px-2 py-1 rounded-lg border bg-teal-500/10 border-teal-500/20 text-teal-700 flex items-center gap-1">
                    <Sprout size={12} className="text-teal-600" />
                    <span className="text-[10px] font-bold">కొత్త రైతు (New Farmer)</span>
                </div>
            ) : (
                <div className="px-2 py-1 rounded-lg border bg-amber-500/10 border-amber-500/20 text-amber-700 flex items-center gap-1">
                    <Star size={12} className="text-amber-500 fill-amber-500" />
                    <span className="text-[10px] font-bold">★ {Number(rating).toFixed(1)} {reviewCount ? `(${reviewCount})` : ''}</span>
                </div>
            )}
        </div>
    );
};
