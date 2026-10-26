import React from 'react';
import { MapPin, ShieldCheck, Clock, Award, Info } from 'lucide-react';

interface TrustPanelProps {
    sourceFarm: string;
    lastVerified: string;
    grade: 'A' | 'B' | 'C' | null;
    verificationSource: string;
    freshness: string;
    rating?: number | null;
    reviewCount?: number;
}

export const TrustPanel: React.FC<TrustPanelProps> = ({
    sourceFarm,
    lastVerified,
    grade,
    verificationSource,
    freshness,
    rating,
    reviewCount,
}) => {
    return (
        <div className="bg-stone-50 rounded-3xl p-6 border border-stone-100 space-y-6">
            <div className="flex justify-between items-start">
                <div className="space-y-1">
                    <p className="text-[10px] font-black uppercase tracking-widest text-stone-400">Provenance Verified</p>
                    <h3 className="text-xl font-bold text-stone-900">{sourceFarm}</h3>
                </div>
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-xl shadow-sm ${
                    grade === 'A' ? 'bg-emerald-100 text-emerald-700' :
                    grade === 'B' ? 'bg-blue-100 text-blue-700' :
                    'bg-amber-100 text-amber-700'
                }`}>
                    {grade || '-'}
                </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-stone-400">
                        <Clock size={12} />
                        <span className="text-[9px] font-black uppercase tracking-widest">Last Verified</span>
                    </div>
                    <p className="text-xs font-bold">{lastVerified}</p>
                </div>
                <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-stone-400">
                        <Award size={12} />
                        <span className="text-[9px] font-black uppercase tracking-widest">Trust Source</span>
                    </div>
                    <p className="text-xs font-bold">{verificationSource}</p>
                </div>
                <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-stone-400">
                        <MapPin size={12} />
                        <span className="text-[9px] font-black uppercase tracking-widest">Location</span>
                    </div>
                    <p className="text-xs font-bold text-stone-600">Approximate area</p>
                </div>
                <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-stone-400">
                        <Info size={12} />
                        <span className="text-[9px] font-black uppercase tracking-widest">Freshness</span>
                    </div>
                    <p className="text-xs font-bold">{freshness}</p>
                </div>
                <div className="space-y-1 col-span-2 pt-2 border-t border-stone-200/60">
                    <div className="flex items-center justify-between">
                        <span className="text-[9px] font-black uppercase tracking-widest text-stone-400">రైతు రేటింగ్ (Farmer Rating)</span>
                        {rating === null || rating === undefined || reviewCount === 0 ? (
                            <span className="text-xs font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200/60">
                                కొత్త రైతు (New Farmer)
                            </span>
                        ) : (
                            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200/60">
                                ★ {Number(rating).toFixed(1)} ({reviewCount} reviews)
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-stone-100 flex gap-3 items-start">
                <ShieldCheck className="text-emerald-500 mt-0.5" size={16} />
                <p className="text-[10px] text-stone-500 leading-relaxed font-medium">
                    This batch was reviewed by the Jayeone AI arbiter using the farmer&apos;s submitted photos and field logs. It is an AI assessment — not a laboratory test or a certification.
                </p>
            </div>
        </div>
    );
};
