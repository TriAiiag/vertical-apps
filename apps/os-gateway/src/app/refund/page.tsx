import { Leaf, RefreshCw, AlertTriangle, CheckCircle } from "lucide-react";
import Link from "next/link";

export default function RefundPage() {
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
                <h1 className="text-4xl font-bold mb-2">Returns & Refund Policy</h1>
                <p className="text-neutral-400 mb-10">Your satisfaction is our priority</p>

                <section className="mb-10">
                    <h2 className="text-xl font-semibold mb-4 text-emerald-400 flex items-center gap-2">
                        <CheckCircle size={20} /> Our Promise
                    </h2>
                    <p className="text-neutral-300 leading-relaxed mb-4">
                        We stand behind the quality of every product we sell. If you receive products that don&apos;t meet your expectations, we will make it right.
                    </p>
                </section>

                <section className="mb-10">
                    <h2 className="text-xl font-semibold mb-4 text-emerald-400 flex items-center gap-2">
                        <RefreshCw size={20} /> When You Can Return
                    </h2>
                    <div className="flex flex-col gap-3">
                        {[
                            "Products are damaged or rotten on delivery",
                            "Wrong items are delivered",
                            "Quality does not match the product description",
                            "Items are missing from your order",
                        ].map((item, i) => (
                            <div key={i} className="flex items-start gap-3 text-neutral-300">
                                <span className="text-emerald-500 mt-0.5">•</span>
                                <span className="text-sm">{item}</span>
                            </div>
                        ))}
                    </div>
                </section>

                <section className="mb-10">
                    <h2 className="text-xl font-semibold mb-4 text-emerald-400 flex items-center gap-2">
                        <AlertTriangle size={20} /> How to Request a Refund
                    </h2>
                    <div className="flex flex-col gap-3">
                        {[
                            "Contact us within 24 hours of receiving your order",
                            "Send a photo of the issue via WhatsApp",
                            "We will review and respond within 12 hours",
                            "Approved refunds will be processed as replacement or credit",
                        ].map((step, i) => (
                            <div key={i} className="flex items-start gap-3 text-neutral-300">
                                <span className="text-emerald-500 font-bold text-sm shrink-0">{i + 1}.</span>
                                <span className="text-sm">{step}</span>
                            </div>
                        ))}
                    </div>
                </section>

                <section className="mb-10">
                    <h2 className="text-xl font-semibold mb-4 text-emerald-400">Important Notes</h2>
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                        <ul className="flex flex-col gap-2 text-sm text-neutral-400">
                            <li>• Since we deal with fresh produce, returns must be reported within 24 hours</li>
                            <li>• Photos are required as proof of quality issues</li>
                            <li>• Refunds are processed as store credit or replacement, not cash refunds</li>
                            <li>• For any disputes, contact us on WhatsApp or email</li>
                        </ul>
                    </div>
                </section>

                <Link href="/store" className="inline-block px-6 py-3 rounded-full bg-emerald-500 text-black font-bold text-sm hover:bg-emerald-400 transition-all">
                    ← Back to Store
                </Link>
            </main>
        </div>
    );
}
