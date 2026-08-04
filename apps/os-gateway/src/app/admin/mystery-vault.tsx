"use client"
import { useState, useEffect } from "react";
import { ShieldAlert, Crosshair, CheckCircle2, XCircle } from "lucide-react";

interface MysteryItem {
    id: string;
    imageUrl: string;
    aiGuess: string;
    confidence: number;
    timestamp: string;
    gps: string;
}

export function HighNoonMysteryVault() {
    // Mock Data simulating labels below the 90% confidence threshold
    const [queue, setQueue] = useState<MysteryItem[]>([
        {
            id: "MV-01",
            imageUrl: "https://images.unsplash.com/photo-1592843058863-953e5e2e1ff2?auto=format&fit=crop&q=80&w=400",
            aiGuess: "Possible Aphid Infestation vs. Dust",
            confidence: 76,
            timestamp: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
            gps: "14.6521° N, 77.8101° E"
        },
        {
            id: "MV-02",
            imageUrl: "https://images.unsplash.com/photo-1628102491629-77858ab5721f?auto=format&fit=crop&q=80&w=400",
            aiGuess: "Sooty Mold / Hard Shadow Conflict",
            confidence: 81,
            timestamp: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
            gps: "14.6544° N, 77.8155° E"
        }
    ]);

    const [processingId, setProcessingId] = useState<string | null>(null);

    const handleAction = async (id: string, action: 'verify' | 'reject') => {
        if (processingId) return;
        setProcessingId(id);
        try {
            const res = await fetch('/api/admin/arbiter-review', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    decisionId: id,
                    status: action === 'verify' ? 'APPROVED' : 'REJECTED',
                    notes: `Master review: ${action}d`,
                }),
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({ error: 'Unknown error' }));
                alert(`Failed: ${err.error}`);
                return;
            }
            setQueue(prev => prev.filter(i => i.id !== id));
        } catch { alert('Network error — please retry'); }
        finally { setProcessingId(null); }
    };

    if (queue.length === 0) {
        return (
            <div className="w-full bg-neutral-900 border border-neutral-800 flex flex-col items-center justify-center p-8 rounded-2xl text-center">
                <ShieldAlert className="text-neutral-700 mb-3" size={32} />
                <h3 className="text-white font-bold">Vault Empty</h3>
                <p className="text-neutral-500 text-xs mt-1">All anomalies resolved. The Sovereign Guard is clean.</p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {queue.map(item => (
                <div key={item.id} className="bg-black/40 border border-amber-500/20 rounded-xl p-4 flex gap-4">
                    <img src={item.imageUrl} alt="Anomaly" className="w-24 h-24 object-cover rounded-lg border border-white/10" />

                    <div className="flex-1 flex flex-col justify-between py-1">
                        <div>
                            <div className="flex items-center gap-2 mb-1">
                                <span className="bg-amber-500/20 text-amber-500 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded">
                                    Anomaly
                                </span>
                                <span className="text-neutral-500 text-[10px] uppercase font-bold tracking-widest">
                                    {new Date(item.timestamp).toLocaleTimeString()}
                                </span>
                            </div>
                            <h4 className="text-white font-bold text-sm">{item.aiGuess}</h4>
                            <div className="flex items-center gap-3 mt-1 text-[10px] text-neutral-400">
                                <span className="flex items-center gap-1"><Crosshair size={10} /> Conf: {item.confidence}%</span>
                                <span>GPS: {item.gps}</span>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 mt-2">
                            <button
                                onClick={() => handleAction(item.id, 'verify')}
                                className="flex-1 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold uppercase tracking-widest py-1.5 rounded flex items-center justify-center gap-1 transition-colors"
                            >
                                <CheckCircle2 size={12} /> Master Verify
                            </button>
                            <button
                                onClick={() => handleAction(item.id, 'reject')}
                                className="flex-1 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 text-[10px] font-bold uppercase tracking-widest py-1.5 rounded flex items-center justify-center gap-1 transition-colors"
                            >
                                <XCircle size={12} /> Discard Data
                            </button>
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
}
