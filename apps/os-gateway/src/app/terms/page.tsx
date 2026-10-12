"use client";

import Link from "next/link";
import { FileText, ArrowLeft } from "lucide-react";

// r133 (#103): /terms was a live 404 on a commerce site taking real orders
// (Play/store compliance and basic buyer trust both expect it). Kept short
// and honest — every claim here matches what the product actually does
// today (COD = pay on harvest; refunds link to the refund policy page).

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "1. Orders & Harvest",
    body: [
      "Every order is harvested after you place it. Vegetables listed on Jayeone are grown by verified natural farmers and pass a crop-scan verification before listing.",
      "Because produce is harvested to order, an order once harvested cannot be resold. Cancellations are accepted until the harvest begins (you will see the order status change to Harvested)."
    ]
  },
  {
    title: "2. Payment",
    body: [
      "Pay on Harvest (Cash on Delivery): payment is collected in cash when your order is delivered. No advance payment is taken.",
      "Online payments, where offered, are processed by Razorpay. The exact amount, including any farmer tip you choose, is shown before you confirm the order."
    ]
  },
  {
    title: "3. Quality & Freshness",
    body: [
      "If produce arrives damaged or below the quality shown, contact support on the day of delivery. We will replace the item or refund it in full, per our Refund Policy.",
      "Minor natural variation in size, shape, and color is expected in chemical-free produce and is not a quality defect."
    ]
  },
  {
    title: "4. Farmer Commitment",
    body: [
      "Farmers set their own prices. Jayeone does not force pricing down; the price you pay is the price the farmer asked for, plus any tip you voluntarily add.",
      "A fixed, transparent platform share is shown to farmers at listing time."
    ]
  },
  {
    title: "5. Accounts & Fair Use",
    body: [
      "You may order as a guest or with your phone number. Keep your phone secure — order tracking and account access are keyed to it.",
      "We may limit accounts that abuse the cancellation policy, since every cancelled harvest wastes a farmer's crop."
    ]
  },
  {
    title: "6. Privacy & Contact",
    body: [
      "We collect only what is needed to deliver your order (name, phone, address) — see our Privacy Policy.",
      "Questions about these terms: hello@triaiiag.com."
    ]
  }
];

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-emerald-500/30 selection:text-emerald-400">
      <div className="relative max-w-4xl mx-auto px-6 py-12 md:py-20">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-emerald-400 transition-colors duration-200 mb-8 group"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
          Back to Gateway
        </Link>

        <header className="mb-12 border-b border-slate-800/80 pb-8">
          <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-emerald-500/10 text-emerald-400 mb-4 border border-emerald-500/20">
            <FileText className="w-8 h-8" />
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight">Terms of Service</h1>
          <p className="text-slate-400 mt-3 text-sm">
            Jayeone OS — farm-to-home marketplace. Last updated: October 2026.
          </p>
        </header>

        <div className="space-y-10">
          {SECTIONS.map((s) => (
            <section key={s.title}>
              <h2 className="text-xl font-bold text-emerald-400 mb-3">{s.title}</h2>
              <div className="space-y-3">
                {s.body.map((p, i) => (
                  <p key={i} className="text-slate-300 leading-relaxed text-[15px]">{p}</p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <footer className="mt-16 pt-8 border-t border-slate-800/80 text-sm text-slate-500 flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/privacy" className="hover:text-emerald-400 transition-colors">Privacy Policy</Link>
          <Link href="/refund" className="hover:text-emerald-400 transition-colors">Refund Policy</Link>
          <a href="mailto:hello@triaiiag.com" className="hover:text-emerald-400 transition-colors">Contact Support</a>
        </footer>
      </div>
    </div>
  );
}
