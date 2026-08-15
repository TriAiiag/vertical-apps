import React from 'react';
import { ShoppingBag } from 'lucide-react';

const CROP_UNITS = [
    { value: 'kg',    label: 'kg — Kilogram' },
    { value: 'litre', label: 'ℓ — Litre' },
    { value: 'bunch', label: 'Bunch (Guchha)' },
    { value: 'dozen', label: 'Dozen (12 pcs)' },
    { value: 'piece', label: 'Piece / Fruit' },
    { value: '100g',  label: '100g (Spices)' },
];

interface ListingPortalProps {
    isVisible: boolean;
    onClose: () => void;
    currentCrop: string;
    listingPrice: string;
    setListingPrice: (price: string) => void;
    listingQuantity: string;
    setListingQuantity: (quantity: string) => void;
    listingNotes: string;
    setListingNotes: (notes: string) => void;
    listingUnit: string;
    setListingUnit: (unit: string) => void;
    onPublish: () => void;
}

export const ListingPortal: React.FC<ListingPortalProps> = ({
    isVisible,
    onClose,
    currentCrop,
    listingPrice,
    setListingPrice,
    listingQuantity,
    setListingQuantity,
    listingNotes,
    setListingNotes,
    listingUnit,
    setListingUnit,
    onPublish
}) => {
    if (!isVisible) return null;

    return (
        <div className="absolute inset-0 bg-black/90 z-[70] flex items-end animate-in fade-in duration-300">
            <div className="w-full bg-neutral-900 rounded-t-[3rem] p-8 border-t border-white/10 shadow-[0_-20px_50px_rgba(0,0,0,0.5)]">
                <div className="w-12 h-1.5 bg-white/10 rounded-full mx-auto mb-8" />
                
                <div className="flex items-center gap-4 mb-6">
                    <div className="w-14 h-14 rounded-2xl bg-amber-500 flex items-center justify-center text-black shadow-[0_0_20px_rgba(245,158,11,0.3)]">
                        <ShoppingBag size={28} />
                    </div>
                    <div>
                        <h3 className="text-white text-2xl font-black italic tracking-tighter">Market Portal</h3>
                        <p className="text-amber-500 text-[10px] font-black uppercase tracking-widest">Sovereign Produce Listing</p>
                    </div>
                </div>

                <div className="space-y-6 mb-8">
                    <div className="bg-white/5 p-6 rounded-3xl border border-white/10">
                        <p className="text-white/40 text-[10px] uppercase font-bold tracking-widest mb-1">Active Crop</p>
                        <p className="text-white text-xl font-bold">{currentCrop}</p>
                    </div>

                    <div className="bg-white/5 p-6 rounded-3xl border border-white/5 relative group focus-within:border-amber-500/50 transition-colors">
                        <p className="text-amber-500 text-[10px] uppercase font-bold tracking-widest mb-1">Price per {listingUnit.toUpperCase()} (₹)</p>
                        <div className="flex items-center gap-3">
                            <span className="text-3xl font-bold text-white/20">₹</span>
                            <input 
                                type="number" 
                                autoFocus
                                className="bg-transparent text-white text-4xl font-black outline-none w-full"
                                placeholder="0.00"
                                value={listingPrice}
                                onChange={(e) => setListingPrice(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="bg-white/5 p-4 rounded-3xl border border-white/5 mb-6">
                        <p className="text-white/40 text-[10px] uppercase font-bold tracking-widest mb-3">Unit of Measure</p>
                        <div className="flex flex-wrap gap-2">
                            {CROP_UNITS.map(u => (
                                <button
                                    key={u.value}
                                    onClick={() => setListingUnit(u.value)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                        listingUnit === u.value
                                            ? 'bg-amber-500 text-black'
                                            : 'bg-white/5 text-white/40 hover:bg-white/10'
                                    }`}
                                >
                                    {u.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="bg-white/5 p-6 rounded-3xl border border-white/5 relative group focus-within:border-emerald-500/50 transition-colors">
                        <p className="text-emerald-500 text-[10px] uppercase font-bold tracking-widest mb-1">Quantity Available ({listingUnit.toUpperCase()})</p>
                        <div className="flex items-center gap-3">
                            <input 
                                type="number" 
                                min="0.5"
                                step="0.5"
                                className="bg-transparent text-white text-4xl font-black outline-none w-full"
                                placeholder="0"
                                value={listingQuantity}
                                onChange={(e) => setListingQuantity(e.target.value)}
                            />
                            <span className="text-xl font-bold text-white/20">{listingUnit.toUpperCase()}</span>
                        </div>
                    </div>

                    <div className="bg-white/5 p-6 rounded-3xl border border-white/5 relative group focus-within:border-purple-500/50 transition-colors">
                        <p className="text-purple-400 text-[10px] uppercase font-bold tracking-widest mb-2">What do you see? (Optional)</p>
                        <textarea 
                            rows={2}
                            className="bg-transparent text-white text-lg font-medium outline-none w-full resize-none placeholder-white/20"
                            placeholder="e.g. yellow spots on lower leaves..."
                            value={listingNotes}
                            onChange={(e) => setListingNotes(e.target.value)}
                        />
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <button 
                        onClick={onClose}
                        className="bg-white/5 text-white/40 py-5 rounded-2xl font-bold uppercase tracking-widest hover:bg-white/10 transition-all"
                    >
                        Not Now
                    </button>
                    <button 
                        onClick={onPublish}
                        className="bg-amber-500 text-black py-5 rounded-2xl font-black text-lg hover:scale-105 active:scale-95 transition-all shadow-xl shadow-amber-500/20"
                    >
                        Publish Listing
                    </button>
                </div>
                
                <p className="text-[10px] text-white/20 text-center mt-6 uppercase tracking-widest font-medium">
                    Listing is verified by Jayeone AI Arbiter
                </p>
            </div>
        </div>
    );
};
