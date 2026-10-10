import Link from "next/link";
import { Radio, BookOpen, ShoppingBag } from "lucide-react";

/**
 * /store/live — Truth Pass rewrite (issue #103 unified P0 mandate).
 *
 * The previous 559-line implementation rendered a fully fabricated
 * live-commerce surface: hardcoded "Ramesh" feeds with fake viewer counts
 * (38/21), stock Vimeo loops, mock 3D-harvest items with Unsplash photos,
 * "X users watching live harvests globally", an urban apartment-pod pitch
 * with a dead WhatsApp number, and dead social counters. None of it was
 * backed by any real live-stream infrastructure.
 *
 * Live farm video is a real roadmap item (P4/P5 territory in the rural UX
 * roadmap). Until the streaming backend exists, this page tells the truth:
 * no streams are running, and points buyers at the two surfaces that ARE
 * real — the storefront and the farmer field journal.
 */
export default function StoreLivePage() {
    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-neutral-50 selection:bg-emerald-500 selection:text-white pb-24 relative overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-900/10 via-neutral-950 to-neutral-950 pointer-events-none" />

            <main className="z-10 max-w-2xl mx-auto flex flex-col items-center justify-center gap-8 min-h-[80vh] px-6 text-center relative">
                <div className="w-20 h-20 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                    <Radio size={32} className="text-emerald-500" />
                </div>

                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-white mb-3">
                        Live farm streams — coming soon
                    </h1>
                    <p className="text-neutral-400 text-sm md:text-base font-light leading-relaxed max-w-md mx-auto">
                        We are building live video from farms so you can see your
                        food being harvested. We will not show you pre-recorded
                        stock clips pretending to be live. When real streams
                        start, they will appear here.
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-4">
                    <Link
                        href="/store"
                        className="px-6 py-3 rounded-full bg-emerald-500 text-black font-bold text-sm hover:bg-emerald-400 transition-all flex items-center justify-center gap-2"
                    >
                        <ShoppingBag size={16} />
                        Shop the Store
                    </Link>
                    <Link
                        href="/journal"
                        className="px-6 py-3 rounded-full bg-white/[0.05] border border-white/10 text-neutral-300 font-semibold text-sm hover:bg-white/[0.1] transition-all flex items-center justify-center gap-2"
                    >
                        <BookOpen size={16} />
                        Read Field Notes
                    </Link>
                </div>
            </main>
        </div>
    );
}
