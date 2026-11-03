"use client";

import React, { useState } from "react";
import Link from "next/link";
import { 
  ArrowLeft, 
  MessageSquare, 
  ShieldCheck, 
  ThumbsUp, 
  Camera, 
  Sparkles, 
  AlertTriangle, 
  ExternalLink
} from "lucide-react";
import { FarmerAppShell } from "@/components/shared/smart-farmer-systems";

interface CommunityPost {
  id: string;
  farmerName: string;
  cluster: string;
  crop: string;
  issueTitle: string;
  description: string;
  aiDiagnosis: string;
  aiRemedy: string;
  phytochemMatch: string;
  upvotes: number;
  commentsCount: number;
  isVerifiedBadge: boolean;
  timestamp: string;
  isPrivateCustomerFacing: boolean;
}

const INITIAL_POSTS: CommunityPost[] = [
  {
    id: "post-1",
    farmerName: "Farmer #402 (Anonymized)",
    cluster: "Anantapur Organic Cluster",
    crop: "Natural Tomatoes",
    issueTitle: "Early Leaf Curl & Yellow Margins detected",
    description: "4-Photo camera scan showed mild whitefly vectors on leaf underside. Used Neem oil emulsified with soap nut extract.",
    aiDiagnosis: "Begomovirus vector early stage (Severity: Low)",
    aiRemedy: "Azadirachtin spray 5ml/liter + marigold trap crops",
    phytochemMatch: "Azadirachtin (CID: 5281303) — Verified anti-feedant",
    upvotes: 24,
    commentsCount: 7,
    isVerifiedBadge: true,
    timestamp: "2 hours ago",
    isPrivateCustomerFacing: true
  },
  {
    id: "post-2",
    farmerName: "Farmer #118 (Anonymized)",
    cluster: "Kadapa Cluster",
    crop: "Red Gram (Arhar)",
    issueTitle: "Pod Borer larvae repellent formulation test",
    description: "Tried Agnihastra (Cow urine + green chili + garlic extract). Excellent knockdown within 24 hours.",
    aiDiagnosis: "Helicoverpa armigera pod borer",
    aiRemedy: "Capsaicin + Allicin organic repellent barrier",
    phytochemMatch: "Allicin (CID: 65036) — Confirmed repellent action",
    upvotes: 41,
    commentsCount: 12,
    isVerifiedBadge: true,
    timestamp: "5 hours ago",
    isPrivateCustomerFacing: true
  }
];

export default function FarmerCommunityHubPage() {
  const [posts, setPosts] = useState<CommunityPost[]>(INITIAL_POSTS);
  const [selectedCropFilter, setSelectedCropFilter] = useState<string>("ALL");
  const [upvotedIds, setUpvotedIds] = useState<Record<string, boolean>>({});

  const handleUpvote = (postId: string) => {
    setPosts((prev) =>
      prev.map((post) => {
        if (post.id === postId) {
          const isAlreadyUpvoted = upvotedIds[postId];
          return {
            ...post,
            upvotes: isAlreadyUpvoted ? post.upvotes - 1 : post.upvotes + 1,
          };
        }
        return post;
      })
    );
    setUpvotedIds((prev) => ({ ...prev, [postId]: !prev[postId] }));
  };

  const filteredPosts = selectedCropFilter === "ALL"
    ? posts
    : posts.filter((p) => p.crop.toLowerCase().includes(selectedCropFilter.toLowerCase()));

  return (
    <FarmerAppShell>
      <div className="min-h-screen bg-neutral-950 text-neutral-100 pb-24 px-4 sm:px-8 pt-6 max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <Link 
              href="/farmer" 
              className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-neutral-400 hover:text-white transition-colors mb-2"
            >
              <ArrowLeft size={14} /> Back to Farmer Portal
            </Link>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
              <MessageSquare className="text-emerald-500" size={28} />
              Farmer Community Hub
            </h1>
            <p className="text-sm text-neutral-400 mt-1">
              Peer-to-peer anonymized diagnostic exchange &amp; AI-scanned organic remedy wisdom.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/community/validator"
              className="px-4 py-2 bg-neutral-900 border border-white/10 hover:border-emerald-500/40 rounded-xl text-xs font-bold text-neutral-300 hover:text-white transition-all flex items-center gap-2"
            >
              <ShieldCheck size={14} className="text-emerald-400" /> Molecular Validator
            </Link>
            <Link
              href="/journal"
              className="px-4 py-2 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 rounded-xl text-xs font-bold text-emerald-400 transition-all flex items-center gap-2"
            >
              <Camera size={14} /> Log 4-Photo Scan
            </Link>
          </div>
        </div>

        {/* Privacy Safeguard Notice */}
        <div className="mb-8 p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex items-start gap-3.5">
          <AlertTriangle className="text-amber-400 shrink-0 mt-0.5" size={18} />
          <div className="text-xs text-neutral-300">
            <span className="font-bold text-amber-400 uppercase tracking-wider">Peer Protection Shield Active:</span> All internal crop diagnostic scans shared here are <strong className="text-white">anonymized peer-to-peer</strong>. Consumer storefront listings only display final 100% healthy pre-harvest validation certificates.
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-6">
          {["ALL", "Tomatoes", "Red Gram", "Chilli", "Turmeric"].map((crop) => (
            <button
              key={crop}
              type="button"
              role="button"
              aria-label={`Filter posts by crop ${crop}`}
              onClick={() => setSelectedCropFilter(crop)}
              className={`px-4 py-2 rounded-full text-xs font-bold tracking-wide transition-all whitespace-nowrap ${
                selectedCropFilter === crop
                  ? "bg-emerald-500 text-neutral-950"
                  : "bg-white/5 text-neutral-400 hover:bg-white/10 hover:text-white"
              }`}
            >
              {crop}
            </button>
          ))}
        </div>

        {/* Feed Posts */}
        <div className="space-y-6">
          {filteredPosts.map((post) => (
            <article 
              key={post.id}
              className="p-6 bg-white/[0.03] border border-white/10 rounded-3xl space-y-4 hover:border-white/20 transition-colors"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center font-bold text-emerald-400 text-xs">
                    P2P
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">{post.farmerName}</span>
                      <span className="text-[10px] px-2 py-0.5 bg-white/5 border border-white/10 rounded-full text-neutral-400">
                        {post.cluster}
                      </span>
                    </div>
                    <span className="text-xs text-neutral-500">{post.timestamp}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-emerald-400 px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full">
                    {post.crop}
                  </span>
                  {post.isVerifiedBadge && (
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 px-2.5 py-1 bg-amber-500/10 border border-amber-500/20 rounded-full flex items-center gap-1">
                      <Sparkles size={11} /> AI-scanned Remedy
                    </span>
                  )}
                </div>
              </div>

              <div>
                <h2 className="text-lg font-bold text-white mb-1.5">{post.issueTitle}</h2>
                <p className="text-sm text-neutral-300 leading-relaxed">{post.description}</p>
              </div>

              {/* AI & Phytochem Analysis Box */}
              <div className="p-4 bg-neutral-900/80 border border-white/5 rounded-2xl grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400 block mb-1">
                    AI Diagnostic Scan
                  </span>
                  <p className="text-xs font-semibold text-emerald-300">{post.aiDiagnosis}</p>
                  <p className="text-xs text-neutral-300 mt-1">{post.aiRemedy}</p>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400 block mb-1">
                    Molecular Phytochemical Verification
                  </span>
                  <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-amber-400" />
                    {post.phytochemMatch}
                  </p>
                </div>
              </div>

              {/* Actions Footer */}
              <div className="flex items-center justify-between pt-2 border-t border-white/5">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    role="button"
                    aria-label={`Upvote remedy for ${post.issueTitle}`}
                    onClick={() => handleUpvote(post.id)}
                    className={`inline-flex items-center gap-2 text-xs font-bold px-4 py-2 rounded-xl border transition-all ${
                      upvotedIds[post.id]
                        ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                        : "bg-white/5 border-white/10 text-neutral-400 hover:text-white"
                    }`}
                  >
                    <ThumbsUp size={14} /> {post.upvotes} Helpful
                  </button>

                  <span className="text-xs text-neutral-400 font-medium">
                    {post.commentsCount} peer verifications
                  </span>
                </div>

                <Link
                  href="/community/validator"
                  className="text-xs font-bold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1.5"
                >
                  Verify Molecule <ExternalLink size={12} />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </FarmerAppShell>
  );
}
