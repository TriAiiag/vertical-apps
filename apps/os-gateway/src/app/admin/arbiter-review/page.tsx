"use client";

import { useState, useEffect } from "react";
import { 
    ShieldCheck, 
    ShieldAlert, 
    MapPin, 
    Camera, 
    CheckCircle2, 
    XCircle, 
    Clock, 
    AlertTriangle,
    ChevronRight,
    MessageSquare,
    ExternalLink,
    RefreshCcw
} from "lucide-react";
import Image from "next/image";

export default function ArbiterReviewPage() {
    const [reviews, setReviews] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedReview, setSelectedReview] = useState<any>(null);
    const [reviewerNotes, setReviewerNotes] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const fetchReviews = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/admin/arbiter-review');
            const data = await res.json();
            setReviews(Array.isArray(data) ? data : data.reviews || []);
        } catch (err) {
            console.error("Failed to load reviews");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchReviews();
    }, []);

    const handleReview = async (status: 'APPROVED' | 'REJECTED') => {
        if (!selectedReview) return;
        setSubmitting(true);
        try {
            const res = await fetch('/api/admin/arbiter-review', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    decisionId: selectedReview.id,
                    status,
                    notes: reviewerNotes
                })
            });
            if (res.ok) {
                setSelectedReview(null);
                setReviewerNotes("");
                fetchReviews();
            }
        } catch (err) {
            console.error("Review submission failed");
        } finally {
            setSubmitting(false);
        }
    };

    if (loading && reviews.length === 0) {
        return (
            <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
                <RefreshCcw className="text-emerald-500 animate-spin" size={32} />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-neutral-950 text-white p-6 lg:p-10">
            <div className="max-w-7xl mx-auto space-y-10">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div>
                        <div className="flex items-center gap-3 mb-2">
                            <div className="p-2 bg-amber-500/20 rounded-lg text-amber-500">
                                <ShieldAlert size={24} />
                            </div>
                            <h1 className="text-3xl font-black tracking-tight">Trust Court: Arbiter Review</h1>
                        </div>
                        <p className="text-neutral-500 text-sm">Human-in-the-loop verification for flagged marketplace evidence</p>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="bg-white/5 border border-white/10 rounded-2xl px-6 py-3 flex items-center gap-3">
                            <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                            <span className="text-amber-500 text-xs font-black uppercase tracking-widest">{reviews.length} PENDING DECISIONS</span>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                    {/* Left: List of Pending Reviews */}
                    <div className="lg:col-span-4 space-y-4 max-h-[70vh] overflow-y-auto pr-2 scrollbar-hide">
                        {reviews.length === 0 ? (
                            <div className="bg-white/5 border border-white/10 rounded-3xl p-10 text-center">
                                <CheckCircle2 className="mx-auto text-emerald-500 mb-4" size={48} />
                                <h3 className="font-bold text-lg text-white">Inbox Zero</h3>
                                <p className="text-neutral-500 text-xs mt-2 uppercase tracking-widest font-black">All Trust Signals are within Nominal Parameters</p>
                            </div>
                        ) : (
                            reviews.map((review) => (
                                <button
                                    key={review.id}
                                    onClick={() => setSelectedReview(review)}
                                    className={`w-full text-left p-5 rounded-3xl border-2 transition-all group relative overflow-hidden ${
                                        selectedReview?.id === review.id 
                                            ? 'bg-amber-500/10 border-amber-500/50' 
                                            : 'bg-white/[0.03] border-white/5 hover:border-white/20'
                                    }`}
                                >
                                    <div className="flex justify-between items-start mb-3">
                                        <span className="px-2 py-1 bg-neutral-800 text-neutral-400 text-[8px] font-black uppercase tracking-widest rounded">
                                            {new Date(review.created_at).toLocaleTimeString()}
                                        </span>
                                        {review.fraud_details && (
                                            <AlertTriangle size={14} className="text-red-500 animate-pulse" />
                                        )}
                                    </div>
                                    <h4 className="font-bold text-white group-hover:text-amber-400 transition-colors">{review.crop_name}</h4>
                                    <p className="text-neutral-500 text-[10px] font-medium uppercase tracking-wider mb-3">by {review.farmers?.name || 'Unknown Farmer'}</p>
                                    
                                    <div className="flex items-center gap-2">
                                        <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
                                            <div className="h-full bg-emerald-500" style={{ width: `${review.confidence}%` }} />
                                        </div>
                                        <span className="text-[10px] font-black text-neutral-400">{review.confidence}%</span>
                                    </div>

                                    {selectedReview?.id === review.id && (
                                        <div className="absolute right-4 bottom-4">
                                            <ChevronRight size={20} className="text-amber-500" />
                                        </div>
                                    )}
                                </button>
                            ))
                        )}
                    </div>

                    {/* Right: Detailed Review Panel */}
                    <div className="lg:col-span-8">
                        {selectedReview ? (
                            <div className="bg-white/[0.03] border border-white/10 rounded-[40px] overflow-hidden flex flex-col h-[70vh] shadow-2xl">
                                <div className="p-8 border-b border-white/5 flex justify-between items-center bg-white/[0.02]">
                                    <div className="flex items-center gap-4">
                                        <div className="w-12 h-12 rounded-2xl bg-amber-500/20 flex items-center justify-center text-amber-500">
                                            <ShieldAlert size={24} />
                                        </div>
                                        <div>
                                            <h3 className="text-xl font-bold text-white">Decision ID: {selectedReview.id.split('-')[0]}</h3>
                                            <p className="text-neutral-500 text-[10px] font-black uppercase tracking-widest">Awaiting Human-in-the-Loop Override</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button 
                                            onClick={() => window.open(`https://www.google.com/maps?q=${selectedReview.lat},${selectedReview.lng}`, '_blank')}
                                            className="p-2 bg-white/5 rounded-full hover:bg-white/10 transition-colors text-neutral-400"
                                            title="View Map"
                                        >
                                            <MapPin size={18} />
                                        </button>
                                    </div>
                                </div>

                                <div className="flex-1 overflow-y-auto p-8 space-y-8 scrollbar-hide">
                                    {/* Fraud Flags Section */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className={`p-5 rounded-3xl border ${selectedReview.fraud_details ? 'bg-red-500/10 border-red-500/20' : 'bg-emerald-500/10 border-emerald-500/20'}`}>
                                            <div className="flex items-center gap-3 mb-2">
                                                {selectedReview.fraud_details ? <AlertTriangle className="text-red-500" size={18} /> : <CheckCircle2 className="text-emerald-500" size={18} />}
                                                <span className="text-[10px] font-black uppercase tracking-widest text-white">Geospatial Integrity</span>
                                            </div>
                                            <p className={`text-xs font-medium ${selectedReview.fraud_details ? 'text-red-400' : 'text-emerald-400'}`}>
                                                {selectedReview.fraud_details || "GPS coordinates verified against registered plot."}
                                            </p>
                                        </div>
                                        <div className={`p-5 rounded-3xl border ${selectedReview.is_live_capture ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-red-500/10 border-red-500/20'}`}>
                                            <div className="flex items-center gap-3 mb-2">
                                                <Camera className={selectedReview.is_live_capture ? "text-emerald-500" : "text-red-500"} size={18} />
                                                <span className="text-[10px] font-black uppercase tracking-widest text-white">Capture Mode</span>
                                            </div>
                                            <p className={`text-xs font-medium ${selectedReview.is_live_capture ? 'text-emerald-400' : 'text-red-400'}`}>
                                                {selectedReview.is_live_capture ? "Verified Live Camera Feed Capture" : "Gallery Upload Detected"}
                                            </p>
                                        </div>
                                    </div>

                                    {/* AI Analysis Section */}
                                    <div className="space-y-4">
                                        <h4 className="text-[10px] font-black uppercase tracking-widest text-neutral-500">Arbiter Intelligence Payload</h4>
                                        <div className="bg-black/40 rounded-3xl p-6 border border-white/5 grid grid-cols-2 gap-6">
                                            <div>
                                                <label className="text-neutral-500 text-[8px] font-black uppercase tracking-widest block mb-1">Detected Issue</label>
                                                <p className="text-white font-bold">{selectedReview.disease || "Healthy"}</p>
                                            </div>
                                            <div>
                                                <label className="text-neutral-500 text-[8px] font-black uppercase tracking-widest block mb-1">AI Confidence</label>
                                                <p className="text-amber-500 font-bold">{selectedReview.confidence}%</p>
                                            </div>
                                            <div>
                                                <label className="text-neutral-500 text-[8px] font-black uppercase tracking-widest block mb-1">AI Recommendation</label>
                                                <p className="text-white/60 text-xs italic">{selectedReview.final_status}</p>
                                            </div>
                                            <div>
                                                <label className="text-neutral-500 text-[8px] font-black uppercase tracking-widest block mb-1">Farmer</label>
                                                <p className="text-emerald-500 font-bold">{selectedReview.farmers?.name}</p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Image Evidence */}
                                    <div className="space-y-4">
                                        <h4 className="text-[10px] font-black uppercase tracking-widest text-neutral-500">Visual Evidence (4-Frame Mandate)</h4>
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                            {selectedReview.scouting_images?.map((img: string, i: number) => (
                                                <div key={i} className="aspect-square bg-neutral-900 rounded-2xl border border-white/10 overflow-hidden relative group cursor-zoom-in">
                                                    <img src={img} alt={`Evidence ${i}`} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                                                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors" />
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Reviewer Input */}
                                    <div className="space-y-4 pt-4 border-t border-white/5">
                                        <h4 className="text-[10px] font-black uppercase tracking-widest text-neutral-500">Reviewer Notes</h4>
                                        <textarea
                                            value={reviewerNotes}
                                            onChange={(e) => setReviewerNotes(e.target.value)}
                                            placeholder="Explain why you are overriding the AI decision..."
                                            className="w-full bg-white/5 border border-white/10 rounded-2xl p-5 text-sm text-white outline-none focus:border-amber-500/50 transition-colors h-24 resize-none"
                                        />
                                    </div>
                                </div>

                                <div className="p-8 border-t border-white/5 bg-white/[0.02] flex gap-4">
                                    <button
                                        disabled={submitting}
                                        onClick={() => handleReview('REJECTED')}
                                        className="flex-1 py-4 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-red-500 hover:text-black transition-all active:scale-95 disabled:opacity-50"
                                    >
                                        REJECT PERMANENTLY
                                    </button>
                                    <button
                                        disabled={submitting}
                                        onClick={() => handleReview('APPROVED')}
                                        className="flex-[2] py-4 bg-emerald-500 text-black rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20 active:scale-95 disabled:opacity-50"
                                    >
                                        {submitting ? "PROCESSING..." : "OVERRIDE & APPROVE"}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="bg-white/[0.02] border border-white/5 border-dashed rounded-[40px] h-[70vh] flex flex-col items-center justify-center text-center p-10">
                                <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center text-neutral-700 mb-6">
                                    <MessageSquare size={32} />
                                </div>
                                <h3 className="text-xl font-bold text-neutral-400">Select a scan to review</h3>
                                <p className="text-neutral-600 text-xs mt-2 max-w-xs uppercase tracking-widest font-black leading-relaxed">
                                    Agronomist audit ensures 100% Trust Envelope integrity for every marketplace listing.
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
