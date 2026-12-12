"use client"

import { useState, useRef } from "react";
import { toast } from "react-hot-toast";
import { FileText, Video, MapPin, ShieldCheck, CheckCircle, Clock, Users, ArrowRight, FileBadge, Upload, Loader2 } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

// =====================================================================
// WO-IC-001 FINAL (T4) — W5: the four farmer-table browser writes
// (referral_code_used | passbook_url | geofence_waypoints+geofence_set_at |
// kyf_status/agristack_id/submitted_at) now go exclusively through the
// admin-gated, validated, CSRF-checked server lane:
//   POST /api/admin/farmers/[id]/verification
// Storage uploads remain client-side (they write no farmer-table rows).
// Authority: #145/7196510756 (W5), #145/7198295045.
// =====================================================================

async function postVerificationAction(
    farmerId: string,
    body: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
    try {
        const res = await fetch(`/api/admin/farmers/${farmerId}/verification`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            return { ok: false, error: data?.error || `Request failed (${res.status})` };
        }
        return { ok: true };
    } catch (err: any) {
        return { ok: false, error: err?.message || "Network error" };
    }
}

export function FarmerVerificationForm({ farmerId }: { farmerId?: string }) {
    const [status, setStatus] = useState<'none' | 'pending' | 'verified'>('none');
    const [referralInput, setReferralInput] = useState('');
    const [showReferralInput, setShowReferralInput] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadedPassbook, setUploadedPassbook] = useState<string | null>(null);
    const [isWalking, setIsWalking] = useState(false);
    const [waypointsCount, setWaypointsCount] = useState(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [agristackId, setAgristackId] = useState('');

    const videoInputRef = useRef<HTMLInputElement>(null);
    const passbookInputRef = useRef<HTMLInputElement>(null);
    const walkerRef = useRef<number | null>(null);
    const waypointsRef = useRef<Array<{lat: number, lng: number, timestamp: number}>>([]);

    const supabase = getSupabaseBrowserClient();

    // Handle live video recording / upload
    const handleRecordVideo = () => {
        if (videoInputRef.current) {
            videoInputRef.current.click();
        }
    };

    const handleVideoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsUploading(true);
        try {
            const path = `farmer-verification/${farmerId || 'unknown'}/proof-video-${Date.now()}.webm`;
            const { error } = await supabase.storage
                .from('farm-media')
                .upload(path, file, { upsert: true });
            if (error) throw error;
            toast.success('Video uploaded successfully! Our team will review it within 24-48 hours.');
        } catch (err) {
            console.error('Video upload failed:', err);
            toast.error('Upload failed. Please check your internet and try again.');
        } finally {
            setIsUploading(false);
        }
    };

    // Handle referral ID submission
    const handleReferralSubmit = async () => {
        if (!referralInput.trim()) return;
        if (!farmerId) return;
        const result = await postVerificationAction(farmerId, {
            action: "referral",
            referral_code_used: referralInput.trim(),
        });
        if (!result.ok) {
            toast.error(result.error || "Could not save referral code. Please try again.");
            return;
        }
        toast.success(`Referral code "${referralInput}" saved. If the referring farmer is verified, your application will be fast-tracked.`);
        setShowReferralInput(false);
    };

    // Handle passbook upload
    const handlePassbookChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsUploading(true);
        try {
            const path = `farmer-verification/${farmerId || 'unknown'}/passbook-${Date.now()}.${file.name.split('.').pop()}`;
            const { data, error } = await supabase.storage
                .from('farm-media')
                .upload(path, file, { upsert: true });
            if (error) throw error;
            const { data: urlData } = supabase.storage.from('farm-media').getPublicUrl(data.path);
            setUploadedPassbook(urlData.publicUrl);
            if (farmerId) {
                // 🔐 WO-IC-001 (W5): server-side checked write (admin lane).
                const result = await postVerificationAction(farmerId, {
                    action: "passbook",
                    passbook_url: urlData.publicUrl,
                });
                if (!result.ok) {
                    toast.error(result.error || 'Passbook record could not be saved.');
                    return;
                }
            }
            toast.success('Passbook uploaded successfully!');
        } catch (err) {
            console.error('Passbook upload failed:', err);
            toast.error('Upload failed. Please try again.');
        } finally {
            setIsUploading(false);
        }
    };

    // Handle walking geofence
    const handleStartPerimeterWalk = () => {
        if (!navigator.geolocation) {
            toast.error('GPS is not available on this device.');
            return;
        }
        setIsWalking(true);
        waypointsRef.current = [];
        setWaypointsCount(0);

        walkerRef.current = window.setInterval(() => {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    waypointsRef.current.push({
                        lat: pos.coords.latitude,
                        lng: pos.coords.longitude,
                        timestamp: Date.now(),
                    });
                    setWaypointsCount(waypointsRef.current.length);
                },
                (err) => console.warn('GPS waypoint error:', err),
                { enableHighAccuracy: true, timeout: 5000 }
            );
        }, 3000); // collect a waypoint every 3 seconds

        // Auto-stop after 5 minutes
        setTimeout(() => {
            if (isWalking) handleStopWalk();
        }, 5 * 60 * 1000);
    };

    const handleStopWalk = async () => {
        if (walkerRef.current) {
            window.clearInterval(walkerRef.current);
            walkerRef.current = null;
        }
        setIsWalking(false);
        const waypoints = waypointsRef.current;
        if (waypoints.length < 4) {
            toast.error('Not enough GPS points collected. Walk the full perimeter of your farm (minimum 4 corners) and try again.');
            return;
        }
        try {
            if (farmerId) {
                // 🔐 WO-IC-001 (W5): server-side checked write (admin lane).
                const result = await postVerificationAction(farmerId, {
                    action: "geofence",
                    waypoints,
                });
                if (!result.ok) {
                    toast.error(result.error || 'Could not save your farm boundary.');
                    return;
                }
            }
            toast.success(`Perimeter walk complete! ${waypoints.length} GPS points saved as your farm boundary.`);
        } catch (err) {
            console.error('Geofence save failed:', err);
            toast.error('Could not save your farm boundary. Please try again.');
        }
    };

    // Handle final submit
    const handleSubmit = async () => {
        setIsSubmitting(true);
        try {
            if (farmerId) {
                // 🔐 WO-IC-001 (W5): server-side checked write (admin lane);
                // submitted_at is stamped server-side, never client-supplied.
                const result = await postVerificationAction(farmerId, {
                    action: "submit",
                    agristack_id: agristackId || "",
                });
                if (!result.ok) {
                    toast.error(result.error || 'Submission failed. Please try again.');
                    return;
                }
            }
            setStatus('pending');
        } catch (err) {
            console.error('Submit failed:', err);
            toast.error('Submission failed. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* Hidden file inputs */}
            <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                capture="environment"
                className="hidden"
                onChange={handleVideoChange}
            />
            <input
                ref={passbookInputRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={handlePassbookChange}
            />

            <div className="bg-amber-500/5 border border-amber-500/10 rounded-xl p-4 flex items-start gap-4">
                <div className="p-2 bg-amber-500/20 rounded-lg">
                    <ShieldCheck className="text-amber-400" size={24} />
                </div>
                <div>
                    <h3 className="text-white font-bold">Know Your Farmer (KYF)</h3>
                    <p className="text-neutral-400 text-sm mt-1">
                        To prevent chemical middlemen, all farmers must verify their identity. We support Land Records, Lease Agreements, or Village Authority letters.
                    </p>
                </div>
            </div>

            <div className="bg-red-500/5 border border-red-500/10 rounded-xl p-4">
                <p className="text-red-400 text-[10px] font-bold uppercase tracking-widest mb-1">Land Dispute Policy</p>
                <p className="text-neutral-500 text-xs">Jayeone OS is a Management Tracker, not a land registry. We verify the ACTION (Natural Farming) against coordinates, not the legal OWNERSHIP. We assume no liability regarding land disputes.</p>
            </div>

            {status === 'none' ? (
                <div className="grid grid-cols-1 gap-4">
                    {/* AgriStack Integration */}
                    <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-6">
                        <label htmlFor="fv-agristack-id" className="text-xs font-bold text-neutral-500 uppercase tracking-widest flex items-center gap-2 mb-3">
                            <FileBadge size={14} className="text-blue-400" /> India AgriStack Farmer ID
                        </label>
                        <input
                            id="fv-agristack-id"
                            type="text"
                            placeholder="e.g. IN-AP-14-XXXX"
                            value={agristackId}
                            onChange={(e) => setAgristackId(e.target.value)}
                            className="w-full bg-black/50 border border-white/10 rounded-xl py-3 px-4 text-sm text-white focus:outline-none focus:border-blue-500/50 mb-2 font-mono"
                        />
                        <p className="text-neutral-500 text-[10px]">Required to link financial payouts to your Carbon & Savings Wallet.</p>
                    </div>

                    {/* Proof of Practice */}
                    <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-2xl p-6 flex flex-col items-center text-center gap-4">
                        <div className="p-3 bg-emerald-500/20 rounded-full">
                            <Video className="text-emerald-400" size={32} />
                        </div>
                        <div>
                            <h4 className="text-white font-bold text-lg">Proof of Practice (Mandatory)</h4>
                            <p className="text-neutral-400 text-xs mt-1">
                                Record a 30s walk-through of your farm. Mention your name and show your organic methods.
                            </p>
                        </div>
                        <button
                            onClick={handleRecordVideo}
                            disabled={isUploading}
                            className="w-full py-3 rounded-xl bg-emerald-500 text-black font-black text-xs uppercase tracking-widest hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/10 flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                            {isUploading ? <Loader2 size={14} className="animate-spin" /> : <Video size={14} />}
                            {isUploading ? 'Uploading...' : 'Record Live Video'}
                        </button>
                    </div>

                    {/* Referral Vouching */}
                    <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-6 flex flex-col items-center text-center gap-4">
                        <Users className="text-blue-400" size={32} />
                        <div>
                            <h4 className="text-white font-bold">Farmer Referral</h4>
                            <p className="text-neutral-500 text-[10px] mt-1">If a verified farmer vouches for you, no land docs are needed.</p>
                        </div>
                        {showReferralInput ? (
                            <div className="w-full flex gap-2">
                                <input
                                    type="text"
                                    placeholder="Enter referral ID..."
                                    value={referralInput}
                                    onChange={(e) => setReferralInput(e.target.value)}
                                    className="flex-1 bg-black/50 border border-white/10 rounded-xl py-2 px-3 text-sm text-white focus:outline-none focus:border-blue-500/50"
                                />
                                <button
                                    onClick={handleReferralSubmit}
                                    className="px-3 py-2 bg-blue-500 text-white text-xs font-bold rounded-xl hover:bg-blue-400"
                                >
                                    Save
                                </button>
                            </div>
                        ) : (
                            <button
                                onClick={() => setShowReferralInput(true)}
                                className="w-full py-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-bold hover:bg-blue-500/20 transition-all"
                            >
                                Enter Referral ID
                            </button>
                        )}
                    </div>

                    {/* Land Records Upload */}
                    <div className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-6">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-2">
                                <ShieldCheck className="text-neutral-500" size={16} />
                                <h4 className="text-white font-bold text-sm">Land Records (Optional)</h4>
                            </div>
                            <span className="text-[10px] font-bold text-neutral-600 uppercase tracking-widest">Ownership Only</span>
                        </div>
                        <p className="text-neutral-500 text-[10px] mb-4">You may upload your Pattadar Passbook here if you feel comfortable. Not required if using Video + Referral.</p>
                        {uploadedPassbook ? (
                            <div className="flex items-center gap-2 p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                                <CheckCircle size={14} className="text-emerald-400" />
                                <span className="text-emerald-400 text-xs font-bold">Passbook uploaded</span>
                            </div>
                        ) : (
                            <button
                                onClick={() => passbookInputRef.current?.click()}
                                disabled={isUploading}
                                className="w-full py-2.5 rounded-xl bg-white/5 border border-white/10 text-neutral-400 text-xs font-bold hover:bg-white/10 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                            >
                                {isUploading ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                                {isUploading ? 'Uploading...' : 'Upload Passbook'}
                            </button>
                        )}
                    </div>

                    {/* Walking Geofence */}
                    <div className="bg-blue-500/5 border border-blue-500/20 rounded-2xl p-6 flex flex-col items-center text-center gap-4">
                        <div className="p-3 bg-blue-500/10 rounded-full">
                            <MapPin className="text-blue-400" size={32} />
                        </div>
                        <div>
                            <h4 className="text-white font-bold text-lg">The Walking Geofence</h4>
                            <p className="text-neutral-400 text-xs mt-1 max-w-sm">
                                Open the app and walk the exact perimeter of your plot. We lock these GPS coordinates as your &apos;Sovereign Boundary&apos;.
                            </p>
                        </div>
                        <div className="w-full bg-black/40 border border-white/5 rounded-xl p-3 flex justify-between items-center text-left">
                            <div>
                                <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">Locked Boundary Status</p>
                                <p className={`text-sm font-bold ${waypointsCount > 0 ? 'text-emerald-400' : 'text-amber-500'}`}>
                                    {isWalking ? `Recording... ${waypointsCount} points` : waypointsCount > 0 ? `${waypointsCount} GPS points saved` : 'Awaiting Perimeter Walk'}
                                </p>
                            </div>
                        </div>
                        {isWalking ? (
                            <button
                                onClick={handleStopWalk}
                                className="w-full py-3 rounded-xl bg-red-500 text-white font-black text-xs uppercase tracking-widest hover:bg-red-400 transition-all flex items-center justify-center gap-2"
                            >
                                <Loader2 size={14} className="animate-spin" /> Stop & Save Boundary
                            </button>
                        ) : (
                            <button
                                onClick={handleStartPerimeterWalk}
                                className="w-full py-3 rounded-xl bg-blue-500 text-black font-black text-xs uppercase tracking-widest hover:bg-blue-400 transition-all shadow-lg shadow-blue-500/10 flex items-center justify-center gap-2"
                            >
                                Start Perimeter Walk <ArrowRight size={14} />
                            </button>
                        )}
                    </div>

                    <button
                        onClick={handleSubmit}
                        disabled={isSubmitting}
                        className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 text-black font-black text-xs uppercase tracking-[0.2em] shadow-xl shadow-emerald-500/10 hover:scale-[1.01] active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-70"
                    >
                        {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : null}
                        {isSubmitting ? 'Submitting...' : 'Submit Soft Verification'}
                    </button>
                </div>
            ) : status === 'pending' ? (
                <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-10 text-center flex flex-col items-center gap-4">
                    <Clock className="text-amber-400" size={48} />
                    <h4 className="text-xl font-bold text-white">Verification Pending</h4>
                    <p className="text-neutral-500 text-sm max-w-sm">
                        Our experts are reviewing your land records and farm video. This usually takes 24-48 hours. We will notify you via WhatsApp once approved.
                    </p>
                    <div className="mt-4 px-4 py-2 bg-amber-500/10 border border-amber-500/20 rounded-full text-amber-400 text-[10px] font-bold uppercase tracking-widest">
                        Status: Under Review
                    </div>
                </div>
            ) : null
            }
        </div>
    );
}
