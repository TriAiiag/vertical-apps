import { Leaf, Phone, MapPin, Mail, MessageCircle } from "lucide-react";
import Link from "next/link";
import { FARMER_WHATSAPP } from "../../lib/feature-flags";

export default function ContactPage() {
    return (
        <div className="min-h-screen bg-neutral-950 text-white font-sans">
            <header className="sticky top-0 bg-neutral-950/90 border-b border-white/10 backdrop-blur-2xl z-50">
                <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
                    <Link href="/store" className="flex items-center gap-2">
                        <Leaf size={20} className="text-emerald-500" />
                        <span className="font-bold text-white">Jayeone Farms</span>
                    </Link>
                </div>
            </header>

            <main className="max-w-4xl mx-auto px-4 py-12">
                <h1 className="text-4xl font-bold mb-2">Contact Us</h1>
                <p className="text-neutral-400 mb-10">We&apos;re here to help</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-10">
                    {FARMER_WHATSAPP ? (
                        <a
                            href={`https://wa.me/${FARMER_WHATSAPP}`}
                            target="_blank" rel="noopener"
                            className="p-6 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:border-emerald-500/30 transition-all group"
                        >
                            <MessageCircle size={24} className="text-emerald-500 mb-3" />
                            <h3 className="font-semibold text-white mb-1">WhatsApp</h3>
                            <p className="text-neutral-500 text-sm">Chat with us for orders and support</p>
                            <p className="text-emerald-400 text-sm font-medium mt-2 group-hover:underline">Message Now →</p>
                        </a>
                    ) : (
                        <div className="p-6 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                            <MessageCircle size={24} className="text-neutral-600 mb-3" />
                            <h3 className="font-semibold text-white mb-1">WhatsApp</h3>
                            <p className="text-neutral-500 text-sm">Our WhatsApp support line is being set up — check back soon.</p>
                        </div>
                    )}

                    <a
                        href="mailto:hello@triaiiag.com"
                        className="p-6 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:border-emerald-500/30 transition-all group"
                    >
                        <Mail size={24} className="text-emerald-500 mb-3" />
                        <h3 className="font-semibold text-white mb-1">Email</h3>
                        <p className="text-neutral-500 text-sm">For business inquiries and partnerships</p>
                        <p className="text-emerald-400 text-sm font-medium mt-2 group-hover:underline">hello@triaiiag.com</p>
                    </a>

                    <div className="p-6 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                        <Phone size={24} className="text-emerald-500 mb-3" />
                        <h3 className="font-semibold text-white mb-1">Phone</h3>
                        <p className="text-neutral-500 text-sm">Mon–Sat, 9 AM – 6 PM</p>
                        <p className="text-emerald-400 text-sm font-medium mt-2">{FARMER_WHATSAPP ? `+91 ${FARMER_WHATSAPP.slice(2)}` : 'Number coming soon'}</p>
                    </div>

                    <div className="p-6 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                        <MapPin size={24} className="text-emerald-500 mb-3" />
                        <h3 className="font-semibold text-white mb-1">Location</h3>
                        <p className="text-neutral-500 text-sm">Andhra Pradesh, India</p>
                        <p className="text-neutral-600 text-xs mt-2">Delivery available in select areas</p>
                    </div>
                </div>

                {/* FAQ */}
                <section className="mb-10">
                    <h2 className="text-xl font-semibold mb-4 text-emerald-400">Common Questions</h2>
                    <div className="flex flex-col gap-4">
                        {[
                            { q: "How do I place an order?", a: "Browse our store, add items to your cart, fill in your delivery details, and confirm via WhatsApp." },
                            { q: "How long does delivery take?", a: "We harvest fresh after you order. Delivery usually takes 1-2 days depending on your location." },
                            { q: "What areas do you deliver to?", a: "Currently delivering in Andhra Pradesh. Contact us for delivery to your area." },
                            { q: "How do I track my order?", a: "After placing your order, you'll receive an order number. Use it on the order tracking page in your account." },
                        ].map((faq, i) => (
                            <div key={i} className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                                <p className="font-semibold text-white text-sm mb-1">{faq.q}</p>
                                <p className="text-neutral-500 text-sm">{faq.a}</p>
                            </div>
                        ))}
                    </div>
                </section>

                <Link href="/store" className="inline-block px-6 py-3 rounded-full bg-emerald-500 text-black font-bold text-sm hover:bg-emerald-400 transition-all">
                    ← Back to Store
                </Link>
            </main>
        </div>
    );
}
