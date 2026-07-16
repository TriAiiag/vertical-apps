'use client';

import { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, ShieldAlert, ChevronRight, Eye, CheckCircle, XCircle, RefreshCw } from 'lucide-react';
import { getSupabase } from '@/lib/supabase';

interface PendingReview {
    id: string;
    sync_id: string;
    farmer_id: string;
    crop_name: string;
    created_at: string;
    image_url?: string;
    confidence: number;
    review_status: string;
    final_diagnosis: string;
    is_gps_verified?: boolean;
    is_live_capture?: boolean;
    session_token_valid?: boolean;
}

export default function ReviewerPage() {
    const [reviews, setReviews] = useState<PendingReview[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedReview, setSelectedReview] = useState<PendingReview | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [token, setToken] = useState<string | null>(null);

    // Get the reviewer's session token on mount
    useEffect(() => {
        const supabase = getSupabase();
        supabase.auth.getSession().then(({ data }) => {
            setToken(data.session?.access_token ?? null);
        });
    }, []);

    const fetchPendingReviews = useCallback(async () => {
        setLoading(true);
        const supabase = getSupabase();
        const { data, error } = await supabase
            .from('arbiter_decisions')
            .select('id, sync_id, farmer_id, crop_name, created_at, confidence, review_status, final_diagnosis, is_gps_verified, is_live_capture, session_token_valid')
            .eq('review_status', 'pending')
            .order('created_at', { ascending: false })
            .limit(50);

        if (!error && data) {
            setReviews(data as PendingReview[]);
        }
        setLoading(false);
    }, []);

    useEffect(() => {
        fetchPendingReviews();
    }, [fetchPendingReviews]);

    const handleDecision = async (decision: 'approve' | 'reject' | 're_scan_requested', comment?: string) => {
        if (!selectedReview || !token) return;
        setSubmitting(true);

        const res = await fetch(`/api/admin/scans/${selectedReview.id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
            },
            body: JSON.stringify({ decision, comment }),
        });

        const result = await res.json();
        if (result.success) {
            // Remove from pending list and clear selection
            setReviews(prev => prev.filter(r => r.id !== selectedReview.id));
            setSelectedReview(null);
        } else {
            console.error('[ReviewPortal] Decision failed:', result.error);
        }
        setSubmitting(false);
    };

    return (
        <div className="min-h-screen bg-stone-50 p-8">
            <div className="max-w-6xl mx-auto space-y-8">
                <header className="flex justify-between items-center">
                    <div>
                        <h1 className="text-3xl font-black text-stone-900 tracking-tight">Expert Review Portal</h1>
                        <p className="text-stone-500 font-medium">Jayeone OS · Sovereign Verification Layer</p>
                    </div>
                    <div className="flex gap-4">
                        <button
                            onClick={fetchPendingReviews}
                            disabled={loading}
                            className="bg-white px-4 py-2 rounded-2xl border border-stone-200 shadow-sm flex items-center gap-2 text-xs font-bold hover:border-emerald-600 transition-colors"
                        >
                            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                            Refresh
                        </button>
                        <div className="bg-white px-4 py-2 rounded-2xl border border-stone-200 shadow-sm flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            <span className="text-xs font-bold text-stone-600">Arbiter Online</span>
                        </div>
                    </div>
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* Pending List */}
                    <div className="lg:col-span-1 space-y-4">
                        <h2 className="text-sm font-black uppercase tracking-widest text-stone-400">
                            Pending Reviews ({reviews.length})
                        </h2>
                        {loading ? (
                            <div className="p-12 text-center bg-white rounded-3xl border border-stone-200">
                                <RefreshCw className="animate-spin mx-auto text-stone-300" size={32} />
                            </div>
                        ) : reviews.length === 0 ? (
                            <div className="p-12 text-center bg-white rounded-3xl border border-stone-200">
                                <CheckCircle className="mx-auto text-emerald-400 mb-3" size={32} />
                                <p className="text-sm font-bold text-stone-400">All clear — no pending reviews</p>
                            </div>
                        ) : (
                            reviews.map(review => (
                                <button
                                    key={review.id}
                                    onClick={() => setSelectedReview(review)}
                                    className={`w-full p-6 rounded-3xl border text-left transition-all ${
                                        selectedReview?.id === review.id
                                        ? 'bg-emerald-900 border-emerald-900 text-white shadow-xl'
                                        : 'bg-white border-stone-200 text-stone-900 hover:border-emerald-600 shadow-sm'
                                    }`}
                                >
                                    <div className="flex justify-between items-start mb-2">
                                        <p className={`text-[10px] font-black uppercase tracking-widest ${selectedReview?.id === review.id ? 'text-emerald-300' : 'text-stone-400'}`}>
                                            {review.sync_id?.slice(0, 12).toUpperCase() ?? review.id.slice(0,8).toUpperCase()}
                                        </p>
                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${review.confidence > 80 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'}`}>
                                            {Math.round(review.confidence * 100)}% AI
                                        </span>
                                    </div>
                                    <p className="font-bold">{review.crop_name}</p>
                                    <p className={`text-xs truncate ${selectedReview?.id === review.id ? 'text-emerald-100/70' : 'text-stone-500'}`}>
                                        {review.final_diagnosis}
                                    </p>
                                </button>
                            ))
                        )}
                    </div>

                    {/* Inspector Panel */}
                    <div className="lg:col-span-2">
                        {selectedReview ? (
                            <div className="bg-white rounded-[3rem] border border-stone-200 shadow-xl overflow-hidden">
                                <div className="p-8 border-b border-stone-100 flex justify-between items-center bg-stone-50/50">
                                    <div className="flex items-center gap-4">
                                        <div className="w-12 h-12 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-600">
                                            <Eye size={24} />
                                        </div>
                                        <div>
                                            <h3 className="text-xl font-bold">{selectedReview.crop_name}</h3>
                                            <p className="text-sm text-stone-500">
                                                ID: {selectedReview.id.slice(0, 12)} · {new Date(selectedReview.created_at).toLocaleString('en-IN')}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-stone-400 mb-1">AI Confidence</p>
                                        <p className="text-2xl font-black text-emerald-600">{Math.round(selectedReview.confidence * 100)}%</p>
                                    </div>
                                </div>

                                <div className="p-8 space-y-6">
                                    {/* Diagnosis */}
                                    <div className="bg-stone-50 rounded-3xl p-6 border border-stone-100">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-stone-400 mb-2">AI Diagnosis</p>
                                        <p className="text-sm font-medium text-stone-800">{selectedReview.final_diagnosis}</p>
                                    </div>

                                    {/* Trust Envelope Checklist */}
                                    <div className="space-y-2">
                                        <p className="text-xs font-black uppercase tracking-widest text-stone-400">Trust Signals</p>
                                        {[
                                            { label: 'GPS Verified', status: selectedReview.is_gps_verified ? 'verified' : 'error', icon: selectedReview.is_gps_verified ? ShieldCheck : ShieldAlert },
                                            { label: 'Live Capture', status: selectedReview.is_live_capture ? 'verified' : 'error', icon: selectedReview.is_live_capture ? ShieldCheck : ShieldAlert },
                                            { label: 'Spectral Consistency', status: 'warning', icon: ShieldAlert },
                                            { label: 'Session Token', status: selectedReview.session_token_valid ? 'verified' : 'error', icon: selectedReview.session_token_valid ? ShieldCheck : ShieldAlert }
                                        ].map(item => (
                                            <div key={item.label} className="flex justify-between items-center p-3 bg-stone-50 rounded-2xl border border-stone-100">
                                                <div className="flex items-center gap-2">
                                                    <item.icon size={14} className={item.status === 'verified' ? 'text-emerald-500' : 'text-amber-500'} />
                                                    <span className="text-xs font-bold text-stone-700">{item.label}</span>
                                                </div>
                                                <span className={`text-[10px] font-black uppercase tracking-widest ${item.status === 'verified' ? 'text-emerald-600' : 'text-amber-600'}`}>
                                                    {item.status}
                                                </span>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Decision Buttons */}
                                    <div className="space-y-3 pt-4 border-t border-stone-100">
                                        <p className="text-xs font-black uppercase tracking-widest text-stone-400">Final Decision</p>
                                        <div className="grid grid-cols-2 gap-3">
                                            <button
                                                onClick={() => handleDecision('approve')}
                                                disabled={submitting}
                                                className="flex flex-col items-center gap-2 p-4 bg-emerald-50 text-emerald-700 rounded-3xl border border-emerald-100 hover:bg-emerald-100 transition-colors disabled:opacity-50"
                                            >
                                                <CheckCircle size={24} />
                                                <span className="text-[10px] font-black uppercase tracking-widest">Approve</span>
                                            </button>
                                            <button
                                                onClick={() => handleDecision('reject')}
                                                disabled={submitting}
                                                className="flex flex-col items-center gap-2 p-4 bg-red-50 text-red-700 rounded-3xl border border-red-100 hover:bg-red-100 transition-colors disabled:opacity-50"
                                            >
                                                <XCircle size={24} />
                                                <span className="text-[10px] font-black uppercase tracking-widest">Reject</span>
                                            </button>
                                            <button
                                                onClick={() => handleDecision('re_scan_requested')}
                                                disabled={submitting}
                                                className="col-span-2 flex items-center justify-center gap-2 p-4 bg-stone-100 text-stone-600 rounded-3xl border border-stone-200 hover:bg-stone-200 transition-colors disabled:opacity-50"
                                            >
                                                <RefreshCw size={18} className={submitting ? 'animate-spin' : ''} />
                                                <span className="text-[10px] font-black uppercase tracking-widest">
                                                    {submitting ? 'Saving...' : 'Request Re-Scan'}
                                                </span>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center p-20 bg-white rounded-[3rem] border border-stone-200 border-dashed text-center space-y-4 min-h-96">
                                <div className="w-20 h-20 bg-stone-50 rounded-full flex items-center justify-center text-stone-300">
                                    <Eye size={40} />
                                </div>
                                <div className="space-y-1">
                                    <h3 className="text-xl font-bold text-stone-900">No Review Selected</h3>
                                    <p className="text-sm text-stone-400">Select a pending scan from the sidebar to begin inspection.</p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
