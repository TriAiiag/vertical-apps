import Link from "next/link";
import { Leaf } from "lucide-react";
import { FARMER_WHATSAPP } from "../lib/feature-flags";

export function Footer() {
    return (
        <footer className="w-full bg-neutral-950 border-t border-white/[0.05] mt-16 pb-20 sm:pb-8">
            <div className="max-w-7xl mx-auto px-6 py-10">
                <div className="flex flex-col sm:flex-row justify-between items-start gap-8">
                    {/* Brand */}
                    <div className="max-w-xs">
                        <div className="flex items-center gap-2 mb-3">
                            <Leaf size={18} className="text-emerald-500" />
                            <span className="text-white font-bold tracking-tight">Jayeone Farms</span>
                        </div>
                        <p className="text-neutral-600 text-xs leading-relaxed">
                            Buy natural vegetables directly from the farm. AI-scanned quality. Zero middlemen.
                        </p>
                    </div>

                    {/* Links */}
                    <div className="flex gap-12">
                        <div className="flex flex-col gap-2">
                            <Link href="/store" className="text-neutral-500 text-sm hover:text-white transition-colors">Store</Link>
                            <Link href="/journal" className="text-neutral-500 text-sm hover:text-white transition-colors">Farm Journal</Link>
                            <Link href="/account" className="text-neutral-500 text-sm hover:text-white transition-colors">My Account</Link>
                        </div>
                        <div className="flex flex-col gap-2">
                            <Link href="/about" className="text-neutral-500 text-sm hover:text-white transition-colors">About Us</Link>
                            <Link href="/contact" className="text-neutral-500 text-sm hover:text-white transition-colors">Contact</Link>
                            <Link href="/refund" className="text-neutral-500 text-sm hover:text-white transition-colors">Returns & Refunds</Link>
                            <Link href="/privacy" className="text-neutral-500 text-sm hover:text-white transition-colors">Privacy Policy</Link>
                            {/* H-1c (r225f): /terms is a real, substantive page —
                                link it so the MRP/price-accuracy commitments it
                                carries are discoverable from every storefront page. */}
                            <Link href="/terms" className="text-neutral-500 text-sm hover:text-white transition-colors">Terms of Service</Link>
                        </div>
                    </div>
                </div>

                {/* Bottom Bar */}
                <div className="mt-8 pt-6 border-t border-white/[0.05] flex flex-col sm:flex-row justify-between items-center gap-2">
                    <p className="text-neutral-700 text-[11px]">
                        © 2026 Jayeone Farms · TriAiiag Technology
                    </p>
                    {FARMER_WHATSAPP ? (
                        <a href={`https://wa.me/${FARMER_WHATSAPP}`} target="_blank" rel="noopener" className="text-neutral-700 text-[11px] hover:text-emerald-400 transition-colors">
                            Need help? Chat on WhatsApp
                        </a>
                    ) : (
                        <span className="text-neutral-700 text-[11px]">
                            WhatsApp support — coming soon
                        </span>
                    )}
                </div>
            </div>
        </footer>
    );
}
