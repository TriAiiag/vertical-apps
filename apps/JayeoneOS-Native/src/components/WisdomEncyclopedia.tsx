import React from 'react';
import { Book, ShieldAlert } from 'lucide-react';

interface WisdomEncyclopediaProps {
    isOpen: boolean;
    onClose: () => void;
}

export const WisdomEncyclopedia: React.FC<WisdomEncyclopediaProps> = ({ isOpen, onClose }) => {
    if (!isOpen) return null;

    return (
        <div className="absolute inset-0 bg-neutral-900 z-[60] flex flex-col p-6 overflow-y-auto animate-in slide-in-from-right duration-500">
            <div className="flex justify-between items-center mb-8 border-b border-white/10 pb-6">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 flex items-center justify-center text-emerald-400 border border-emerald-500/20 shadow-[0_0_20px_rgba(16,185,129,0.2)]">
                        <Book size={24} />
                    </div>
                    <div>
                        <h2 className="text-white text-2xl font-black italic tracking-tighter">Jayeone Wisdom</h2>
                        <p className="text-emerald-500 text-[10px] font-black uppercase tracking-widest">Offline Life-Science Encyclopedia</p>
                    </div>
                </div>
                <button
                    onClick={onClose}
                    className="text-white/30 hover:text-white bg-white/5 w-10 h-10 rounded-full flex items-center justify-center border border-white/10"
                >
                    ✕
                </button>
            </div>

            <div className="space-y-10 pb-24">
                <section className="space-y-4">
                    <h3 className="text-white font-black text-sm uppercase tracking-[0.2em] flex items-center gap-3">
                        <div className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                        Fermentation Suite
                    </h3>
                    <div className="grid grid-cols-1 gap-4">
                        {[
                            { name: "Jeevamrit", desc: "Universal vitality booster. 7-day fermentation of cow dung, urine, jaggery.", intensity: "High" },
                            { name: "Dashparni Extract", desc: "Broad-spectrum pest repellent. 40-day soak of 10 types of leaves.", intensity: "Master" },
                            { name: "Sonthastra", desc: "Anti-fungal shield. Boiling ginger, garlic, and chili in urine.", intensity: "Medium" }
                        ].map((item, i) => (
                            <div key={i} className="bg-black/40 border border-white/5 p-5 rounded-[24px] hover:border-indigo-500/30 transition-all group">
                                <div className="flex justify-between items-start mb-2">
                                    <h4 className="text-white font-black text-lg tracking-tight group-hover:text-indigo-400 transition-colors uppercase italic">{item.name}</h4>
                                    <span className="text-[8px] font-black bg-white/5 text-neutral-500 px-2 py-0.5 rounded-full uppercase">{item.intensity}</span>
                                </div>
                                <p className="text-neutral-500 text-sm font-medium leading-relaxed">{item.desc}</p>
                            </div>
                        ))}
                    </div>
                </section>

                <section className="space-y-4">
                    <h3 className="text-white font-black text-sm uppercase tracking-[0.2em] flex items-center gap-3">
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Companion Strategies
                    </h3>
                    <div className="grid grid-cols-1 gap-3">
                        {[
                            { pair: "Tomato + Marigold", benefit: "Repels soil nematodes", type: "Repellent" },
                            { pair: "Chili + Maize", benefit: "Maize acts as a border trap crop", type: "Trap" },
                            { pair: "Carrot + Leek", benefit: "Confusion methodology for carrot fly", type: "Nutrient" }
                        ].map((item, i) => (
                            <div key={i} className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5 group hover:bg-white/10 transition-all">
                                <div>
                                    <p className="text-white font-black text-xs uppercase tracking-widest">{item.pair}</p>
                                    <p className="text-neutral-500 text-[10px] font-medium mt-1">{item.benefit}</p>
                                </div>
                                <span className={`text-[8px] font-black px-2 py-1 rounded-lg uppercase ${item.type === 'Trap' ? 'bg-orange-500/10 text-orange-500' :
                                        item.type === 'Repellent' ? 'bg-blue-500/10 text-blue-500' :
                                            'bg-emerald-500/10 text-emerald-500'
                                    }`}>
                                    {item.type}
                                </span>
                            </div>
                        ))}
                    </div>
                </section>

                <div className="bg-emerald-500/10 border border-emerald-500/20 p-6 rounded-[32px] text-center">
                    <ShieldAlert className="text-emerald-500 mx-auto mb-3" size={32} />
                    <h4 className="text-white font-black text-sm uppercase tracking-tighter">Wisdom Verified</h4>
                    <p className="text-neutral-400 text-[10px] mt-1 font-medium italic">“Soil is the soul. Healing the soil heals the world.”</p>
                </div>
            </div>
        </div>
    );
};
