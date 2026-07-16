import React, { useState } from 'react';
import { AlertCircle, X, ChevronDown, Send } from 'lucide-react';

const DISPUTE_REASONS = [
    { value: 'quality_issue', label: 'Quality Issue', description: 'Product looks different from what was advertised' },
    { value: 'wrong_item', label: 'Wrong Item', description: 'Received a different crop or variety' },
    { value: 'missing_item', label: 'Missing Item', description: 'Part of the order was not delivered' },
    { value: 'freshness', label: 'Not Fresh', description: 'Product arrived stale or spoiled' },
    { value: 'trust_mismatch', label: 'Trust Score Mismatch', description: 'Actual quality does not match the AI verification score' },
    { value: 'other', label: 'Other', description: 'Something else went wrong' },
];

interface DisputeModalProps {
    orderId: string;
    farmerId: string;
    scanId?: string;
    onClose: () => void;
    gatewayUrl: string;
    authToken?: string;
}

export const DisputeModal: React.FC<DisputeModalProps> = ({
    orderId,
    farmerId,
    scanId,
    onClose,
    gatewayUrl,
    authToken,
}) => {
    const [reasonCode, setReasonCode] = useState('');
    const [complaintText, setComplaintText] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async () => {
        if (!reasonCode || !complaintText.trim()) return;
        setSubmitting(true);
        setError(null);

        try {
            const res = await fetch(`${gatewayUrl}/api/disputes`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}),
                },
                body: JSON.stringify({
                    orderId,
                    farmerId,
                    scanId,
                    reasonCode,
                    complaintText: complaintText.trim(),
                }),
            });

            const data = await res.json();
            if (data.success) {
                setSubmitted(true);
            } else {
                setError(data.error ?? 'Failed to submit dispute. Please try again.');
            }
        } catch {
            setError('Network error. Check your connection and try again.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4">
            <div className="bg-white rounded-[2rem] w-full max-w-md shadow-2xl overflow-hidden">
                {/* Header */}
                <div className="p-6 border-b border-stone-100 flex justify-between items-start">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center text-red-500">
                            <AlertCircle size={20} />
                        </div>
                        <div>
                            <p className="font-bold text-stone-900">Raise a Dispute</p>
                            <p className="text-xs text-stone-400">Order #{orderId.slice(0, 8).toUpperCase()}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 text-stone-400 hover:text-stone-900 transition-colors">
                        <X size={18} />
                    </button>
                </div>

                {submitted ? (
                    /* Success state */
                    <div className="p-8 text-center space-y-4">
                        <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mx-auto">
                            <Send className="text-emerald-500" size={28} />
                        </div>
                        <div>
                            <p className="font-bold text-stone-900">Dispute Submitted</p>
                            <p className="text-sm text-stone-500 mt-1">Our team will review within 24–48 hours and contact you directly.</p>
                        </div>
                        <button onClick={onClose} className="w-full py-3 bg-stone-100 rounded-2xl text-xs font-black uppercase tracking-widest text-stone-600 hover:bg-stone-200 transition-colors">
                            Close
                        </button>
                    </div>
                ) : (
                    <div className="p-6 space-y-5">
                        {/* Reason Selector */}
                        <div className="space-y-2">
                            <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">What went wrong?</label>
                            <div className="relative">
                                <select
                                    value={reasonCode}
                                    onChange={e => setReasonCode(e.target.value)}
                                    className="w-full appearance-none bg-stone-50 border border-stone-200 rounded-2xl py-3 px-4 text-sm font-medium focus:outline-none focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all"
                                >
                                    <option value="">Select a reason...</option>
                                    {DISPUTE_REASONS.map(r => (
                                        <option key={r.value} value={r.value}>{r.label}</option>
                                    ))}
                                </select>
                                <ChevronDown size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
                            </div>
                            {reasonCode && (
                                <p className="text-xs text-stone-400 px-1">
                                    {DISPUTE_REASONS.find(r => r.value === reasonCode)?.description}
                                </p>
                            )}
                        </div>

                        {/* Free Text */}
                        <div className="space-y-2">
                            <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">Describe the issue</label>
                            <textarea
                                value={complaintText}
                                onChange={e => setComplaintText(e.target.value)}
                                rows={4}
                                maxLength={500}
                                placeholder="e.g. The tomatoes arrived with visible bruising and the quality score said 92%..."
                                className="w-full bg-stone-50 border border-stone-200 rounded-2xl py-3 px-4 text-sm font-medium focus:outline-none focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all resize-none"
                            />
                            <p className="text-right text-[10px] text-stone-300">{complaintText.length}/500</p>
                        </div>

                        {error && (
                            <p className="text-xs text-red-600 bg-red-50 px-4 py-3 rounded-2xl border border-red-100">{error}</p>
                        )}

                        {/* Submit */}
                        <button
                            onClick={handleSubmit}
                            disabled={!reasonCode || !complaintText.trim() || submitting}
                            className="w-full py-4 bg-red-600 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-red-500 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            {submitting ? 'Submitting...' : 'Submit Dispute'}
                        </button>

                        <p className="text-[10px] text-stone-400 text-center">
                            Disputes are reviewed by the Jayeone sovereign council within 48 hours.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
};
