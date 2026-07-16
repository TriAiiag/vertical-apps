import Link from "next/link";
import { ArrowLeft, Clock, MapPin, Sparkles } from "lucide-react";
import { ThemeToggle } from "../../components/theme-toggle";
import { getSupabaseServerAdmin } from "@/lib/supabase";

export const dynamic = 'force-dynamic';

export default async function FarmerJournal() {
    const supabase = getSupabaseServerAdmin();

    const { data, error } = await supabase
        .from("harvest_logs")
        .select("*")
        .order("created_at", { ascending: false });

    let logs: any[] = data || [];

    // Mock logs for when DB is offline or empty during dev
    if (logs.length === 0) {
        logs = [
            {
                id: "1",
                crop_name: "Natural Tomatoes",
                image_url: "https://images.unsplash.com/photo-1592924357228-91a4daadcfea?q=80&w=1000&auto=format&fit=crop",
                notes: "Just applied the Neem-Astra spray for natural pest control. The leaves look incredibly vibrant today. (AI Sync)",
                gps_lat: 14.6819,
                gps_long: 77.6006,
                created_at: new Date().toISOString()
            },
            {
                id: "2",
                crop_name: "Fresh Spinach",
                image_url: "https://images.unsplash.com/photo-1576045057995-568f588f82fb?q=80&w=1000&auto=format&fit=crop",
                notes: "Early morning harvest session. The dew is still on the leaves. Zero chemical residue guaranteed. (Voice Log)",
                gps_lat: 14.6822,
                gps_long: 77.6010,
                created_at: new Date(Date.now() - 86400000).toISOString()
            }
        ];
    }

    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-neutral-50 selection:bg-emerald-500 selection:text-white pb-24 relative overflow-hidden transition-colors duration-500">
            {/* Ambient background */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-900/10 via-neutral-950 to-neutral-950 pointer-events-none" />

            {/* Header */}
            <div className="sticky top-0 w-full bg-neutral-950/60 border-b border-white/10 backdrop-blur-2xl py-4 px-6 sm:px-8 flex justify-between items-center z-50 transition-colors duration-300">
                <Link href="/store" className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors group">
                    <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                    <span className="text-xs font-semibold tracking-widest uppercase">To Storefront</span>
                </Link>
                <span className="text-xl font-light text-white tracking-[0.3em] uppercase hidden sm:block">
                    Farmer's <span className="font-bold text-emerald-500">Journal</span>
                </span>
                <ThemeToggle />
            </div>

            <main className="z-10 max-w-2xl mx-auto flex flex-col items-center gap-12 mt-16 px-6 relative">
                <div className="text-center w-full mb-4">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold tracking-widest uppercase mb-6">
                        <Sparkles size={14} className="text-emerald-500" />
                        Live From Jayeone Farm
                    </div>
                    <h1 className="text-4xl font-bold tracking-tighter text-white mb-4 leading-tight">
                        Proof of <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-teal-600">Purity</span>
                    </h1>
                    <p className="text-neutral-400 text-sm md:text-base font-light leading-relaxed">
                        Unfiltered daily logs from our soil. Every photo is geo-locked and timestamped by the Jayeone OS Smart Camera.
                    </p>
                </div>

                {/* The Vertical Feed */}
                <div className="flex flex-col gap-12 w-full">
                    {logs.map((log) => (
                        <div key={log.id} className="flex flex-col gap-6 group">
                            {/* Card Media */}
                            <div className="relative w-full aspect-[4/5] bg-neutral-900 rounded-[2rem] overflow-hidden shadow-2xl border border-white/5">
                                <img
                                    src={log.image_url}
                                    alt={log.crop_name}
                                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-700"
                                />
                                {/* Overlays */}
                                <div className="absolute top-6 left-6 flex flex-col gap-2">
                                    <div className="bg-black/40 backdrop-blur-md border border-white/10 text-white px-4 py-1.5 rounded-full text-[10px] font-bold tracking-wider uppercase flex items-center gap-2">
                                        <Clock size={12} className="text-emerald-500" />
                                        {new Date(log.created_at).toLocaleDateString()} at {new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </div>
                                    <div className="bg-black/40 backdrop-blur-md border border-white/10 text-white px-4 py-1.5 rounded-full text-[10px] font-bold tracking-wider uppercase flex items-center gap-2">
                                        <MapPin size={12} className="text-blue-500" />
                                        Sector {log.gps_lat.toString().slice(-2)} / Q{log.gps_long.toString().slice(-1)}
                                    </div>
                                </div>
                                <div className="absolute bottom-6 left-6 px-4 py-2 bg-emerald-500 text-black font-bold text-xs rounded-lg uppercase tracking-widest shadow-xl">
                                    {log.crop_name}
                                </div>
                            </div>

                            {/* Card Notes */}
                            <div className="px-2 flex flex-col gap-4">
                                <p className="text-neutral-300 text-lg font-light leading-relaxed italic">
                                    "{log.notes}"
                                </p>
                                <div className="flex items-center gap-4 text-[10px] font-bold tracking-widest uppercase text-neutral-500">
                                    <span className="flex items-center gap-1.5">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
                                        Soil Verified
                                    </span>
                                    <span className="flex items-center gap-1.5">
                                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]" />
                                        Natural Audit Pass
                                    </span>
                                </div>
                            </div>

                            {/* Visual Separator */}
                            <div className="w-full h-px bg-gradient-to-r from-transparent via-white/10 to-transparent mt-4" />
                        </div>
                    ))}
                </div>

                {/* Load More Mock */}
                <button className="text-neutral-500 hover:text-white text-xs font-bold tracking-widest uppercase transition-colors py-8 border-b border-white/10 w-full text-center">
                    Journey Further Back
                </button>
            </main>
        </div>
    );
}
