"use client";

import Link from "next/link";
import { Shield, Eye, Calendar, RefreshCw, Trash2, ArrowLeft } from "lucide-react";

// 🔐 SECURITY FIX (P0-L1 — ACTUAL OFFENDER, Phase-6 audit 2026-09-02):
// The submitted Phase-6 bundle shipped an honest privacy page for the
// MARKETING site (triaiiag-web) but left THIS page — the one linked from
// the gateway footer and shown to actual users — over-promising DPDP
// rights ("absolute rights", "revoke instantly", "immediate deletion")
// with no backing endpoints. The patch below rewrites those claims to
// match reality (DPO-mediated, 30 days, seasonal purge) while keeping the
// page's design intact. L-1 is not closed until THIS page is honest.

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-emerald-500/30 selection:text-emerald-400">
      {/* Background radial glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full bg-emerald-900/10 blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-teal-900/10 blur-[120px]" />
      </div>

      <div className="relative max-w-4xl mx-auto px-6 py-12 md:py-20">
        {/* Back Button */}
        <Link 
          href="/" 
          className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-emerald-400 transition-colors duration-200 mb-8 group"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
          Back to Gateway
        </Link>


        {/* Header */}
        <header className="mb-12 border-b border-slate-800/80 pb-8">
          <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-emerald-500/10 text-emerald-400 mb-4 border border-emerald-500/20 shadow-[0_0_15px_rgba(16,185,129,0.1)]">
            <Shield className="w-8 h-8" />
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-100 to-emerald-400 bg-clip-text text-transparent">
            Privacy Policy & Consent Framework
          </h1>
          <p className="text-slate-400 mt-3 text-lg">
            Compliance with the Digital Personal Data Protection (DPDP) Act, India · Effective June 2026
          </p>
        </header>

        {/* Content */}
        <main className="space-y-12">
          {/* Summary Alert */}
          <div className="p-6 rounded-2xl bg-slate-900/50 border border-slate-800/80 backdrop-blur-md relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500" />
            <h2 className="text-xl font-semibold text-emerald-400 mb-2 flex items-center gap-2">
              <Eye className="w-5 h-5" /> Our Commitment to Farmers & Customers
            </h2>
            <p className="text-slate-300 leading-relaxed text-sm">
              We process agricultural and personal data strictly on a lawful basis with explicit consent.
              Under India's DPDP Act you have rights to access, correct, and erase your data.
              These rights are currently exercised by contacting our customer support team at{" "}
              <a href="mailto:hello@triaiiag.com" className="text-emerald-400 underline hover:text-emerald-300">
                hello@triaiiag.com
              </a>, not through automated self-service endpoints. We do not retain information
              longer than necessary to fulfill your crop's seasonal lifecycle.
            </p>
          </div>

          {/* Section 1: Purpose & Lawful Processing */}
          <section className="space-y-4">
            <h2 className="text-2xl font-bold text-white flex items-center gap-2 border-l-2 border-emerald-500 pl-3">
              1. Purpose of Data Processing
            </h2>
            <p className="text-slate-300 leading-relaxed">
              We collect and process personal and agricultural data for the following specific purposes:
            </p>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <li className="p-4 rounded-xl bg-slate-900/30 border border-slate-800/50">
                <span className="font-semibold text-white block mb-1">AI Crop Diagnostics</span>
                <span className="text-slate-400 text-sm">Farmer-submitted crop images and voice notes are analyzed using AI/LLM models to identify pest infestations and offer disease mitigation strategies.</span>
              </li>
              <li className="p-4 rounded-xl bg-slate-900/30 border border-slate-800/50">
                <span className="font-semibold text-white block mb-1">Marketplace Operations</span>
                <span className="text-slate-400 text-sm">Processing order checkout, verification, secure escrow holding, and merchant delivery status updates via payment gateways (Razorpay).</span>
              </li>
            </ul>
          </section>

          {/* Section 2: Dynamic Data Retention */}
          <section className="space-y-4">
            <h2 className="text-2xl font-bold text-white flex items-center gap-2 border-l-2 border-emerald-500 pl-3">
              2. Dynamic Data Retention (Seasonal Purge)
            </h2>
            <p className="text-slate-300 leading-relaxed">
              Under the DPDP Act's purpose-limitation requirement, personal data must not be stored longer than necessary. 
              Because agricultural monitoring is tied to crop seasons, we have implemented a **dynamic seasonal data retention protocol**:
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 my-6">
              <div className="flex flex-col items-center text-center p-6 rounded-2xl bg-slate-900/20 border border-slate-800/80">
                <Calendar className="w-8 h-8 text-emerald-400 mb-3" />
                <span className="font-semibold text-white block text-sm mb-1">Active Cycle (Retention)</span>
                <span className="text-xs text-slate-400">All uploaded images/audio are preserved for up to 180 days while the crop plot remains active.</span>
              </div>
              <div className="flex flex-col items-center text-center p-6 rounded-2xl bg-slate-900/20 border border-slate-800/80">
                <RefreshCw className="w-8 h-8 text-teal-400 mb-3" />
                <span className="font-semibold text-white block text-sm mb-1">Harvest (Grace Period)</span>
                <span className="text-xs text-slate-400">Once crop is marked harvested, files enter a 30-day grace period for final yield verification.</span>
              </div>
              <div className="flex flex-col items-center text-center p-6 rounded-2xl bg-slate-900/20 border border-slate-800/80">
                <Trash2 className="w-8 h-8 text-rose-400 mb-3" />
                <span className="font-semibold text-white block text-sm mb-1">Automated Deletion</span>
                <span className="text-xs text-slate-400">Our automated cron jobs systematically delete the source binaries, keeping only anonymized yield statistics.</span>
              </div>
            </div>
          </section>

          {/* Section 3: Data Principal Rights */}
          <section className="space-y-4">
            <h2 className="text-2xl font-bold text-white flex items-center gap-2 border-l-2 border-emerald-500 pl-3">
              3. Your Rights as a Data Principal
            </h2>
            <p className="text-slate-300 leading-relaxed">
              You can exercise the following rights by contacting our customer support team at{" "}
              <a href="mailto:hello@triaiiag.com" className="text-emerald-400 underline hover:text-emerald-300">
                hello@triaiiag.com
              </a>{" "}
              (self-service endpoints are on our roadmap):
            </p>
            <div className="space-y-3">
              <div className="flex gap-3 items-start">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-2.5 flex-shrink-0" />
                <p className="text-slate-300 text-sm">
                  <strong className="text-white">Right to Withdraw Consent:</strong> You can request withdrawal of your data permission; we action it within 30 days of verification.
                </p>
              </div>
              <div className="flex gap-3 items-start">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-2.5 flex-shrink-0" />
                <p className="text-slate-300 text-sm">
                  <strong className="text-white">Right to Erasure (Right to be Forgotten):</strong> You can request deletion of your historical images and voice recordings; we action verified requests within 30 days. Seasonal media (180 days+) is purged automatically.
                </p>
              </div>
              <div className="flex gap-3 items-start">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-2.5 flex-shrink-0" />
                <p className="text-slate-300 text-sm">
                  <strong className="text-white">Right to Nominate:</strong> In the event of death or incapacity, a nominated representative can manage your agricultural data.
                </p>
              </div>
            </div>
          </section>
        </main>

        {/* Footer */}
        <footer className="mt-20 border-t border-slate-900 pt-8 text-center text-xs text-slate-500">
          <p>© 2026 JayeoneOS. Managed in full compliance with the Ministry of Electronics and Information Technology (MeitY) guidelines.</p>
        </footer>
      </div>
    </div>
  );
}
