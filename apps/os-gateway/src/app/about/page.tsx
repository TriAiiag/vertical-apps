import { Leaf, Users, Shield, Truck, Heart } from "lucide-react";
import Link from "next/link";

export default function AboutPage() {
    return (
        <div className="min-h-screen bg-neutral-950 text-white font-sans">
            {/* Header */}
            <header className="sticky top-0 bg-neutral-950/90 border-b border-white/10 backdrop-blur-2xl z-50">
                <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
                    <Link href="/store" className="flex items-center gap-2">
                        <Leaf size={20} className="text-emerald-500" />
                        <span className="font-bold text-white">Jayeone Farms</span>
                    </Link>
                </div>
            </header>

            <main className="max-w-4xl mx-auto px-4 py-12">
                <h1 className="text-4xl font-bold mb-2">About Us</h1>
                <p className="text-neutral-400 mb-10">The story behind Jayeone Farms</p>

                {/* Story */}
                <section className="mb-12">
                    <h2 className="text-xl font-semibold mb-4 text-emerald-400">Our Mission</h2>
                    <p className="text-neutral-300 leading-relaxed mb-4">
                        Jayeone Farms is built on a simple belief: <strong>everyone deserves access to truly natural, natural farming food.</strong> We connect farmers directly to families, removing middlemen and ensuring fair prices for both.
                    </p>
                    <p className="text-neutral-300 leading-relaxed">
                        Every vegetable on our platform is grown using traditional farming methods — no synthetic fertilizers, no chemical pesticides. We use AI technology to verify crop quality and document the entire growth journey from seed to harvest.
                    </p>
                </section>

                {/* How it works */}
                <section className="mb-12">
                    <h2 className="text-xl font-semibold mb-6 text-emerald-400">How It Works</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {[
                            { icon: Leaf, title: "Farmer Grows", desc: "Our partner farmers grow crops using natural methods. No chemicals, ever." },
                            { icon: Shield, title: "We Verify", desc: "AI-powered quality checks ensure every product meets our standards." },
                            { icon: Truck, title: "We Deliver", desc: "Fresh produce is harvested and delivered directly to your door." },
                            { icon: Heart, title: "You Enjoy", desc: "Your family gets the freshest, healthiest food at fair prices." },
                        ].map((step, i) => (
                            <div key={i} className="p-5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                                <step.icon size={20} className="text-emerald-500 mb-3" />
                                <h3 className="font-semibold text-white mb-1">{step.title}</h3>
                                <p className="text-neutral-500 text-sm">{step.desc}</p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Team */}
                <section className="mb-12">
                    <h2 className="text-xl font-semibold mb-4 text-emerald-400">Built by TriAiiag Technology</h2>
                    <p className="text-neutral-300 leading-relaxed">
                        Jayeone Farms is a product of TriAiiag Technology — a team dedicated to using AI and automation to solve real problems in agriculture. We work closely with farmers in Andhra Pradesh, India, and are expanding to serve more regions.
                    </p>
                </section>

                {/* Values */}
                <section className="mb-12">
                    <h2 className="text-xl font-semibold mb-4 text-emerald-400">Our Values</h2>
                    <div className="flex flex-col gap-3">
                        {[
                            { icon: Users, text: "Fair prices for farmers and customers" },
                            { icon: Shield, text: "Transparency in every product" },
                            { icon: Leaf, text: ", zero chemicals" },
                            { icon: Heart, text: "Healthier families, stronger communities" },
                        ].map((v, i) => (
                            <div key={i} className="flex items-center gap-3 text-neutral-300">
                                <v.icon size={16} className="text-emerald-500 shrink-0" />
                                <span className="text-sm">{v.text}</span>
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
