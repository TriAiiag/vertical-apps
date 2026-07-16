import React from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';

interface TrustBadgeProps {
    status: 'Verified Clean' | 'In Harvest' | 'Limited' | 'Unverified';
    score: number;
}

export const TrustBadge: React.FC<TrustBadgeProps> = ({ status, score }) => {
    const isVerified = status === 'Verified Clean';
    
    return (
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
    );
};
