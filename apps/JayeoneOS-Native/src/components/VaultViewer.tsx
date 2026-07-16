import React from 'react';
import { Zap, UploadCloud } from 'lucide-react';
import { HarvestPayload } from '@jayeone/shared-logic';
import { sendVaultItemViaSms } from '../lib/sms-fallback';

interface VaultViewerProps {
    isOpen: boolean;
    onClose: () => void;
    vaultContents: HarvestPayload[];
    onSync: () => void;
    onClearSynced: () => void;
    onAnalyze: (item: HarvestPayload) => void;
    onListFromVault: (item: HarvestPayload) => void;
}

export const VaultViewer: React.FC<VaultViewerProps> = ({
    isOpen,
    onClose,
    vaultContents,
    onSync,
    onClearSynced,
    onAnalyze,
    onListFromVault
}) => {
    if (!isOpen) return null;

    const hasSyncedItems = vaultContents.some(i => i.status === 'synced');

    return (
        <div className="absolute inset-0 bg-black/95 z-50 flex flex-col p-6 overflow-y-auto">
            <div className="flex justify-between items-center mb-6 border-b border-white/20 pb-4">
                <div className="flex items-center gap-3">
                    <UploadCloud className="text-white" size={24} />
                    <h2 className="text-white text-xl font-bold tracking-widest">OFFLINE VAULT</h2>
                </div>
                <div className="flex gap-4">
                    {hasSyncedItems && (
                        <button
                            onClick={onClearSynced}
                            className="bg-white/5 border border-white/20 text-white/70 hover:text-white px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all"
                        >
                            Optimize Storage
                        </button>
                    )}
                    {vaultContents.length > 0 && (
                        <button
                            onClick={onSync}
                            className="bg-green-500 hover:bg-green-400 text-black px-4 py-2 rounded-lg font-bold transition-colors shadow-[0_0_15px_rgba(46,204,113,0.4)]"
                        >
                            SYNC ({vaultContents.length})
                        </button>
                    )}
                    <button
                        onClick={onClose}
                        className="text-white/50 hover:text-white bg-white/10 px-4 py-2 rounded-lg font-bold"
                    >
                        CLOSE
                    </button>
                </div>
            </div>

            {vaultContents.length === 0 ? (
                <div className="flex flex-col items-center justify-center mt-20 opacity-50">
                    <UploadCloud size={64} className="text-white mb-4" />
                    <p className="text-white text-center">Vault is completely empty. Take a photo to save it offline.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-6 pb-20">
                    {vaultContents.map((item) => (
                        <div key={item.id} className="bg-white/5 border border-white/10 rounded-xl overflow-hidden shadow-lg p-4">
                            <div className="flex justify-between items-center mb-2">
                                <span className="text-green-400 font-bold text-xs uppercase tracking-wider flex items-center gap-2">
                                    {item.cropName}
                                    {item.status === 'synced' && <span className="px-1.5 py-0.5 bg-green-500/20 text-green-400 text-[8px] rounded border border-green-500/30">SYNCED</span>}
                                    {item.status === 'queued' && <span className="px-1.5 py-0.5 bg-blue-500/20 text-blue-400 text-[8px] rounded border border-blue-500/30 animate-pulse">QUEUED</span>}
                                    {item.status === 'failed_retryable' && <span className="px-1.5 py-0.5 bg-amber-500/20 text-amber-400 text-[8px] rounded border border-amber-500/30">RETRY {item.retry_count || 0}/3</span>}
                                </span>
                                <span className="text-white/40 text-[10px]">{new Date(item.timestamp).toLocaleTimeString()}</span>
                            </div>
                            <img src={`data:image/jpeg;base64,${item.images[0]}`} className={`w-full h-48 object-cover rounded-lg border border-white/20 transition-opacity ${item.status === 'synced' ? 'opacity-50 grayscale' : ''}`} alt="Harvest" />
                            <div className="mt-3 bg-black/50 p-3 rounded-lg border border-white/5 relative">
                                <p className="text-white/80 text-sm font-serif italic">"{item.notes}"</p>
                                <button
                                    onClick={() => onAnalyze(item)}
                                    disabled={item.status === 'synced' || item.status === 'queued'}
                                    className={`absolute top-2 right-2 p-1.5 rounded-lg transition-all border ${
                                        item.status === 'synced' || item.status === 'queued'
                                            ? 'bg-neutral-800 text-neutral-600 border-neutral-700 cursor-not-allowed'
                                            : 'bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500 hover:text-white border-indigo-500/30'
                                    }`}
                                    title={item.status === 'synced' ? "Already Synced" : "Analyze with Jayeone AI"}
                                >
                                    <Zap size={12} fill="currentColor" />
                                </button>
                            </div>
                            <p className="text-[10px] font-mono text-white/30 mt-2">GPS: {item.lat.toFixed(4)}, {item.lng.toFixed(4)}</p>
                            
                            {item.status === 'synced' && (
                                <button
                                    onClick={() => {
                                        onClose();
                                        onListFromVault(item);
                                    }}
                                    className="mt-3 w-full py-2 bg-amber-500/20 border border-amber-500/40 text-amber-400 
                                               text-[10px] font-bold uppercase tracking-widest rounded-xl hover:bg-amber-500/30 transition-all"
                                >
                                    🌾 List This Harvest
                                </button>
                            )}

                            {item.status === 'failed_retryable' && (item.retry_count ?? 0) >= 2 && !navigator.onLine && (
                                <button
                                    onClick={() => sendVaultItemViaSms(item, (import.meta as any).env.VITE_SMS_SHORTCODE || '560011')}
                                    className="mt-4 w-full py-3 bg-orange-500/20 border border-orange-500/40 text-orange-400 
                                               text-[10px] font-bold uppercase tracking-widest rounded-xl hover:bg-orange-500/30 transition-all"
                                >
                                    📡 Share Offline Sync (No Data Required)
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
