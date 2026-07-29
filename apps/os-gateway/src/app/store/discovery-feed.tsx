"use client"

import { useState, useEffect } from "react";
import { Play, Users, Heart, MessageCircle, ShoppingBag } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

interface FeedItem {
    id: string;
    farmer: string;
    location: string;
    action: string;
    video: string;
    viewers: number;
}

export function DiscoveryFeed() {
    const [feeds, setFeeds] = useState<FeedItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const fetchFarmers = async () => {
            const supabase = getSupabaseBrowserClient();
            // Fetch top 5 verified farmers from the farmers table
            const { data } = await supabase
                .from('farmers')
                .select('id, name')
                .limit(5);

            if (data && data.length > 0) {
                const mappedFeeds: FeedItem[] = data.map((f, index) => ({
                    id: f.id,
                    farmer: f.name || 'Verified Farmer',
                    location: 'Narpala Sector',
                    action: index % 2 === 0 ? 'Harvesting Fresh Vegetables' : 'Natural Field Scouting',
                    video: index % 2 === 0 
                        ? 'https://player.vimeo.com/external/494252666.sd.mp4?s=72ce10330364e0dd8a46b696fa2f1b40&profile_id=165'
                        : 'https://player.vimeo.com/external/403403274.sd.mp4?s=d0f04c7c8c3c1b6a1b6a1b6a1b6a1b6a&profile_id=165',
                    viewers: 12 + index * 4
                }));
                setFeeds(mappedFeeds);
            }
            setIsLoading(false);
        };

        fetchFarmers();
    }, []);

    if (isLoading) return <div className="w-full h-48 animate-pulse bg-white/5 rounded-3xl" />;
    if (feeds.length === 0) return null;
    return (
        <div className="w-full space-y-4">
            <div className="flex justify-between items-center px-1">
                <h3 className="text-sm font-black uppercase tracking-[0.2em] text-emerald-500">Live from the Farm</h3>
                <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-[10px] font-bold text-white/50 uppercase tracking-widest">12 Farms Streaming</span>
                </div>
            </div>

            <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide snap-x">
                {feeds.map((feed) => (
                    <div key={feed.id} className="relative flex-shrink-0 w-72 aspect-[9/16] rounded-3xl overflow-hidden snap-start bg-neutral-900 border border-white/5 group">
                        <video
                            src={feed.video}
                            autoPlay
                            loop
                            muted
                            playsInline
                            className="w-full h-full object-cover opacity-80"
                        />

                        {/* Overlay Content */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent" />

                        <div className="absolute top-4 left-4 flex items-center gap-2 bg-red-500 px-2 py-1 rounded-lg shadow-lg">
                            <Play size={10} className="fill-white text-white" />
                            <span className="text-[10px] font-black text-white uppercase tracking-widest">LIVE</span>
                        </div>

                        <div className="absolute bottom-4 left-4 right-4 space-y-3">
                            <div>
                                <h4 className="text-white font-bold text-base leading-tight">Farmer {feed.farmer}</h4>
                                <p className="text-emerald-500 text-[10px] font-bold uppercase tracking-widest">{feed.action} • {feed.location}</p>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <button className="flex items-center justify-center gap-2 py-2 bg-white/10 backdrop-blur-md rounded-xl text-[10px] font-bold text-white hover:bg-white/20 transition-all">
                                    <Users size={12} /> {feed.viewers}
                                </button>
                                <button 
                                    onClick={() => {
                                        const storeGrid = document.querySelector('main');
                                        if (storeGrid) storeGrid.scrollIntoView({ behavior: 'smooth' });
                                    }}
                                    className="flex items-center justify-center gap-2 py-2 bg-emerald-500 rounded-xl text-[10px] font-bold text-black hover:bg-emerald-400 active:scale-95 transition-all cursor-pointer"
                                >
                                    <ShoppingBag size={12} /> Buy Now
                                </button>
                            </div>
                        </div>

                        {/* Social Interaction Floating Icons (PDD Style) */}
                        <div className="absolute right-4 bottom-24 flex flex-col gap-4 text-white">
                            <button className="flex flex-col items-center gap-1 group/icon">
                                <div className="p-2 bg-black/40 backdrop-blur-md rounded-full border border-white/10 group-hover/icon:scale-110 transition-all">
                                    <Heart size={18} />
                                </div>
                                <span className="text-[9px] font-bold">1.2k</span>
                            </button>
                            <button className="flex flex-col items-center gap-1 group/icon">
                                <div className="p-2 bg-black/40 backdrop-blur-md rounded-full border border-white/10 group-hover/icon:scale-110 transition-all">
                                    <MessageCircle size={18} />
                                </div>
                                <span className="text-[9px] font-bold">84</span>
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
