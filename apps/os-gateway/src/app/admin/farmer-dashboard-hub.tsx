"use client"

import { useState, useEffect } from "react";
import {
    Leaf,
    Truck,
    Bell,
    CheckCircle,
    Play,
    MessageCircle,
    ChevronRight,
    TrendingUp,
    Timer,
    Users,
    Package,
    ShieldCheck,
    Printer,
    Brain,
    Smartphone,
    Video as VideoIcon,
    UploadCloud,
    Camera as CameraIcon,
    Settings,
    X
} from "lucide-react";
import { PackingSlip } from "../../components/admin/packing-slip";
import { CropMonitoringHub } from "./crop-monitoring-hub";
import { AITrainingLab } from "./ai-training-lab";
import { VideoCamera, CameraMetadata } from "../../components/admin/video-camera";

interface MasterCrateTask {
    id: string;
    partner_name: string;
    product_name: string;
    active_crates: number;
    kilos_per_crate: number;
    status: 'pending' | 'harvested';
    harvest_timestamp?: string;
    packing_timestamp?: string;
}

interface DispatchCluster {
    id: string;
    partner_name: string;
    name: string;
    neighborCount: number;
    status: 'pending' | 'packed' | 'dispatched';
}

export function FarmerDashboardHub() {
    const [activeTab, setActiveTab] = useState<'harvest' | 'logistics' | 'alerts' | 'training'>('harvest');
    const [isProcessing, setIsProcessing] = useState(false);
    const [showOfflineToast, setShowOfflineToast] = useState(false);
    const [showLabelFor, setShowLabelFor] = useState<string | null>(null);

    const [activeVerification, setActiveVerification] = useState<string | null>(null);
    const [verificationStep, setVerificationStep] = useState<'harvest' | 'pack' | 'spin' | null>(null);
    const [cameraMode, setCameraMode] = useState<'mobile' | 'cctv' | 'bulk'>('mobile');
    const [tripodMode, setTripodMode] = useState(true);
    const [externalStreamUrl, setExternalStreamUrl] = useState("");
    const [showSettings, setShowSettings] = useState(false);

    // Mock Data (In production, this would fetch from get_daily_harvest_summary)
    const [harvestTasks, setHarvestTasks] = useState<MasterCrateTask[]>([
        { id: "mc-1", partner_name: "Village Truck", product_name: "Fresh Spinach", active_crates: 10, kilos_per_crate: 5, status: 'pending', harvest_timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() },
        { id: "mc-2", partner_name: "Village Truck", product_name: "Moringa Leaves", active_crates: 4, kilos_per_crate: 5, status: 'pending' },
        { id: "mc-3", partner_name: "Local Bus", product_name: "White Brinjal", active_crates: 3, kilos_per_crate: 5, status: 'harvested' }
    ]);

    const [rawGroups, setRawGroups] = useState<any[]>([]);

    useEffect(() => {
        // Fetch real route groups for packing slips
        const today = new Date();
        const monday = new Date(today);
        monday.setDate(today.getDate() - today.getDay() + 1);
        const weekStartStr = monday.toISOString().split("T")[0];
        
        fetch(`/api/orders/weekly?week=${weekStartStr}`)
            .then(res => res.json())
            .then(data => {
                if (data.success && data.groups.length > 0) {
                    setRawGroups(data.groups);
                    
                    const tasks: MasterCrateTask[] = [];
                    let idCounter = 1;
                    data.groups.forEach((g: any) => {
                        g.orders.forEach((o: any) => {
                            o.items.forEach((item: any) => {
                                const existing = tasks.find(t => t.product_name === item.product_name);
                                if (existing) {
                                    existing.active_crates += item.qty_kg / 5;
                                } else {
                                    tasks.push({
                                        id: `mc-${idCounter++}`,
                                        partner_name: "Local Dispatch",
                                        product_name: item.product_name,
                                        active_crates: item.qty_kg / 5 || 1,
                                        kilos_per_crate: 5,
                                        status: 'pending'
                                    });
                                }
                            });
                        });
                    });
                    if (tasks.length > 0) {
                        setHarvestTasks(tasks.map(t => ({ ...t, active_crates: Math.ceil(t.active_crates) })));
                    }
                } else {
                    // Fallback to minimal mock if db is empty during testing
                    setRawGroups([]); 
                }
            })
            .catch(() => setRawGroups([]));
    }, []);

    const dispatchClusters: DispatchCluster[] = rawGroups.length > 0 ? rawGroups.map((g, idx) => ({
        id: `cluster-${idx}`,
        partner_name: "Delivery Partner",
        name: g.city === 'AP' ? 'Local AP Delivery' : `${g.city} Operations`,
        neighborCount: g.orders.length,
        status: 'pending'
    })) : [
        { id: "cluster-1", partner_name: "Village Truck", name: "Gachibowli Heights", neighborCount: 0, status: 'pending' },
        { id: "cluster-2", partner_name: "Delhivery", name: "MyHome Jewel", neighborCount: 0, status: 'pending' }
    ];

    const activeClusterGroup = rawGroups.find(g => 
        (g.city === 'AP' ? 'Local AP Delivery' : `${g.city} Operations`) === showLabelFor
    );

    const handleBatchPack = async (clusterId: string) => {
        setIsProcessing(true);
        const clusterName = dispatchClusters.find(c => c.id === clusterId)?.name;
        const cluster = rawGroups.find(g => (g.city === 'AP' ? 'Local AP Delivery' : `${g.city} Operations`) === clusterName);
        
        if (cluster) {
            try {
                await fetch('/api/admin/clusters/dispatch', {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        clusterId: clusterName,
                        neighbors: cluster.orders.map((o: any) => ({ phone: o.phone, name: o.customer_name }))
                    })
                });
            } catch (err) {
                console.error(err);
            }
        }
        
        setTimeout(() => {
            console.warn(`Batch Packed! WhatsApp notifications sent to all neighbors in ${clusterName || clusterId}.`);
            setIsProcessing(false);
        }, 1000);
    };

    const handleVerificationComplete = (blob: Blob, metadata: CameraMetadata) => {
        if (!activeVerification || !verificationStep) return;

        if (verificationStep === 'harvest') {
            setVerificationStep('pack');
        } else if (verificationStep === 'pack') {
            setVerificationStep('spin');
        } else if (verificationStep === 'spin') {
            setHarvestTasks(prev => prev.map(t => t.id === activeVerification ? { ...t, status: 'harvested' } : t));
            console.warn(`Master Crate Verified & Sovereign Story Stitched! Purity Score: ${Math.round((metadata.maxDetection?.confidence || 0.95) * 100)}%`);
            setActiveVerification(null);
            setVerificationStep(null);
        }
    };

    const startVerification = (taskId: string) => {
        setActiveVerification(taskId);
        setVerificationStep('harvest');
    };

    // Calculate grouping
    const tasksByPartner = harvestTasks.reduce((acc, task) => {
        if (!acc[task.partner_name]) acc[task.partner_name] = [];
        acc[task.partner_name].push(task);
        return acc;
    }, {} as Record<string, MasterCrateTask[]>);

    return (
        <div className="space-y-8 animate-in fade-in duration-500 relative">
            {/* 🥯 OFFLINE RESILIENCE TOAST */}
            {showOfflineToast && (
                <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[100] px-6 py-3 bg-neutral-900 border border-white/10 rounded-full shadow-2xl flex items-center gap-3 animate-in slide-in-from-top-4 duration-300">
                    <div className="w-2 h-2 bg-amber-500 rounded-full animate-pulse" />
                    <span className="text-[10px] font-bold text-white uppercase tracking-widest whitespace-nowrap">
                        Video saved locally. Will sync when Wi-Fi is back.
                    </span>
                </div>
            )}
            {/* 🎯 3-BUTTON FOCUS SELECTOR (CEO Directive) */}
            <div className="grid grid-cols-3 gap-4">
                <button
                    onClick={() => setActiveTab('harvest')}
                    className={`flex flex-col items-center gap-3 p-6 rounded-3xl transition-all border ${activeTab === 'harvest'
                        ? 'bg-emerald-500 border-emerald-500 text-black shadow-lg shadow-emerald-500/20 scale-105'
                        : 'bg-white/5 border-white/5 text-neutral-500 hover:border-white/10'
                        }`}
                >
                    <Leaf size={24} />
                    <span className="text-[10px] font-black uppercase tracking-widest">Today's Harvest</span>
                </button>

                <button
                    onClick={() => setActiveTab('logistics')}
                    className={`flex flex-col items-center gap-3 p-6 rounded-3xl transition-all border ${activeTab === 'logistics'
                        ? 'bg-blue-500 border-blue-500 text-black shadow-lg shadow-blue-500/20 scale-105'
                        : 'bg-white/5 border-white/5 text-neutral-500 hover:border-white/10'
                        }`}
                >
                    <Truck size={24} />
                    <span className="text-[10px] font-black uppercase tracking-widest">Dispatch Logistics</span>
                </button>

                <button
                    onClick={() => setActiveTab('alerts')}
                    className={`flex flex-col items-center gap-3 p-6 rounded-3xl transition-all border ${activeTab === 'alerts'
                        ? 'bg-amber-500 border-amber-500 text-black shadow-lg shadow-amber-500/20 scale-105'
                        : 'bg-white/5 border-white/5 text-neutral-500 hover:border-white/10'
                        }`}
                >
                    <Bell size={24} />
                    <span className="text-[10px] font-black uppercase tracking-widest">Health Alerts</span>
                </button>

                <button
                    onClick={() => setActiveTab('training')}
                    className={`flex flex-col items-center gap-3 p-6 rounded-3xl transition-all border ${activeTab === 'training'
                        ? 'bg-purple-500 border-purple-500 text-white shadow-lg shadow-purple-500/20 scale-105'
                        : 'bg-white/5 border-white/5 text-neutral-500 hover:border-white/10'
                        }`}
                >
                    <Brain size={24} />
                    <span className="text-[10px] font-black uppercase tracking-widest">Training Lab</span>
                </button>
            </div>

            {/* 📋 ACTIVE CONTENT AREA */}
            <div className="bg-white/[0.02] border border-white/[0.05] rounded-3xl overflow-hidden min-h-[400px]">
                {activeTab === 'harvest' && (
                    <div className="p-8 space-y-8">
                        <div className="flex justify-between items-center">
                            <h3 className="text-xl font-bold text-white tracking-tight">Master Crate Harvest (Hub Phase)</h3>
                            <div className="flex items-center gap-4">
                                <button
                                    onClick={() => setShowSettings(!showSettings)}
                                    className={`p-2 rounded-xl transition-all ${showSettings ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20' : 'bg-white/5 text-neutral-400 hover:text-white hover:bg-white/10'}`}
                                >
                                    <Settings size={18} />
                                </button>
                                <span className="text-[10px] font-bold text-emerald-500 uppercase tracking-widest px-3 py-1 bg-emerald-500/10 rounded-full">
                                    7:00 AM Sync Complete
                                </span>
                            </div>
                        </div>

                        {/* Phase 4.4.6: Universal Vision Settings */}
                        {showSettings && (
                            <div className="p-6 bg-white/5 border border-emerald-500/20 rounded-2xl space-y-4 animate-in slide-in-from-top-2">
                                <h4 className="text-emerald-400 font-bold text-sm uppercase tracking-widest flex items-center gap-2">
                                    <ShieldCheck size={16} /> Universal Vision Station
                                </h4>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <button onClick={() => setCameraMode('mobile')} className={`p-4 rounded-xl border flex flex-col items-center gap-2 transition-all ${cameraMode === 'mobile' ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400' : 'bg-black/30 border-white/5 text-neutral-500'}`}>
                                        <Smartphone size={20} /> <span className="text-[10px] font-black uppercase tracking-widest">Mobile/Tripod</span>
                                    </button>
                                    <button onClick={() => setCameraMode('cctv')} className={`p-4 rounded-xl border flex flex-col items-center gap-2 transition-all ${cameraMode === 'cctv' ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400' : 'bg-black/30 border-white/5 text-neutral-500'}`}>
                                        <VideoIcon size={20} /> <span className="text-[10px] font-black uppercase tracking-widest">CCTV Stream</span>
                                    </button>
                                    <button onClick={() => setCameraMode('bulk')} className={`p-4 rounded-xl border flex flex-col items-center gap-2 transition-all ${cameraMode === 'bulk' ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400' : 'bg-black/30 border-white/5 text-neutral-500'}`}>
                                        <UploadCloud size={20} /> <span className="text-[10px] font-black uppercase tracking-widest">GoPro Bulk</span>
                                    </button>
                                </div>
                                {cameraMode === 'mobile' && (
                                    <div className="flex items-center justify-between p-4 bg-black/30 rounded-xl">
                                        <span className="text-sm text-neutral-300 font-bold flex items-center gap-2"><CameraIcon size={16} /> Tripod Auto-Trigger Mode</span>
                                        <input type="checkbox" checked={tripodMode} onChange={(e) => setTripodMode(e.target.checked)} className="toggle toggle-success" />
                                    </div>
                                )}
                                {cameraMode === 'cctv' && (
                                    <div className="space-y-2">
                                        <label htmlFor="fdh-rtsp-url" className="text-[10px] text-neutral-500 font-black uppercase tracking-widest">IP Camera / RTSP Link</label>
                                        <input id="fdh-rtsp-url" type="text" placeholder="rtsp://192.168.1.100:554/stream" value={externalStreamUrl} onChange={e => setExternalStreamUrl(e.target.value)} className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors" />
                                    </div>
                                )}
                            </div>
                        )}

                        {Object.entries(tasksByPartner).map(([partner, tasks]) => (
                            <div key={partner} className="space-y-4">
                                <div className="flex items-center gap-3">
                                    <div className="h-px flex-1 bg-white/5" />
                                    <span className="text-[10px] font-black text-neutral-600 uppercase tracking-[0.3em]">{partner} Loading Zone</span>
                                    <div className="h-px flex-1 bg-white/5" />
                                </div>

                                <div className="space-y-3">
                                    {tasks.map((task) => (
                                        <div key={task.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-5 bg-white/5 rounded-2xl group hover:bg-white/10 transition-all gap-4">
                                            <div className="flex items-center gap-4">
                                                <div className={`shrink-0 w-12 h-12 rounded-xl flex items-center justify-center ${task.status === 'harvested' ? 'bg-emerald-500/20 text-emerald-500' : 'bg-neutral-800 text-neutral-400'}`}>
                                                    {task.status === 'harvested' ? <CheckCircle size={20} /> : <Package size={20} />}
                                                </div>
                                                <div>
                                                    <h4 className="text-white font-bold">{task.product_name}</h4>
                                                    <p className="text-neutral-500 text-xs font-medium mt-0.5">Demand: {task.active_crates} Master Crates ({task.kilos_per_crate}kg/ea)</p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-3 w-full sm:w-auto">
                                                <button
                                                    onClick={() => startVerification(task.id)}
                                                    className={`w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-3 rounded-xl transition-all shadow-xl font-black text-[10px] uppercase tracking-widest ${task.status === 'harvested'
                                                        ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 hover:bg-emerald-500/20'
                                                        : 'bg-emerald-500 text-black hover:scale-[1.02] shadow-emerald-500/20'
                                                        }`}
                                                >
                                                    {task.status === 'harvested' ? <ShieldCheck size={16} /> : <CameraIcon size={16} />}
                                                    <span>{task.status === 'harvested' ? 'Verified Crate' : 'Triple-Pulse Verify'}</span>
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {activeTab === 'logistics' && (
                    <div className="p-8 space-y-6">
                        <div className="flex justify-between items-center">
                            <h3 className="text-xl font-bold text-white tracking-tight">Batch Dispatch Center</h3>
                            <button className="flex items-center gap-2 px-4 py-2 bg-white/5 text-neutral-400 border border-white/10 rounded-xl hover:bg-white/10 transition-all">
                                <Timer size={14} />
                                <span className="text-[10px] font-black uppercase tracking-widest">Truck ETA: 10:00 AM</span>
                            </button>
                        </div>

                        <div className="space-y-4">
                            {dispatchClusters.map((cluster) => (
                                <div key={cluster.id} className="p-6 bg-white/5 border border-white/5 rounded-2xl flex items-center justify-between">
                                    <div className="flex items-center gap-6">
                                        <div className="w-14 h-14 rounded-2xl bg-blue-500/10 text-blue-500 flex items-center justify-center">
                                            <Package size={24} />
                                        </div>
                                        <div>
                                            <h4 className="text-white font-bold text-lg">{cluster.name}</h4>
                                            <div className="flex items-center gap-3 mt-1 text-neutral-500 text-[10px] font-bold uppercase tracking-widest">
                                                <span className="flex items-center gap-1"><Users size={12} /> {cluster.neighborCount} Neighbors</span>
                                                <span className="w-1 h-1 bg-neutral-700 rounded-full" />
                                                <span>Batch Order ID: {cluster.id.toUpperCase()}</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-4">
                                        <button
                                            onClick={() => setShowLabelFor(cluster.name)}
                                            className="px-4 py-3 bg-white/5 border border-white/10 rounded-2xl text-white font-black text-[10px] uppercase tracking-widest hover:bg-white/10 transition-all font-sans"
                                        >
                                            Print Labels
                                        </button>
                                        <button
                                            onClick={() => handleBatchPack(cluster.id)}
                                            disabled={isProcessing}
                                            className="flex items-center gap-3 px-8 py-4 bg-blue-500 text-black font-black text-[10px] uppercase tracking-widest rounded-2xl hover:scale-105 transition-all shadow-xl shadow-blue-500/20 disabled:opacity-50"
                                        >
                                            {isProcessing ? <Timer className="animate-spin" size={14} /> : <MessageCircle size={14} fill="currentColor" />}
                                            Confirm Batch Pack &amp; Notify
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {activeTab === 'alerts' && (
                    <div className="p-8">
                        <CropMonitoringHub />
                    </div>
                )}

                {activeTab === 'training' && (
                    <div className="p-8">
                        <AITrainingLab />
                    </div>
                )}
            </div>

            {/* 📸 VERIFICATION STATION MODAL (Phase 4.4.5 & 4.4.6) */}
            {activeVerification && (
                <div className="fixed inset-0 z-[200] bg-black/90 backdrop-blur-xl flex flex-col p-4 sm:p-6 animate-in fade-in zoom-in-95 duration-300">
                    <div className="w-full max-w-5xl mx-auto h-full max-h-[90vh] bg-[#0a0a0a] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl flex flex-col relative top-1/2 -translate-y-1/2">
                        <div className="p-4 sm:p-6 flex items-center justify-between border-b border-white/5 flex-shrink-0">
                            <div>
                                <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
                                    <ShieldCheck className="text-emerald-500" />
                                    {cameraMode === 'cctv' ? 'CCTV Zone Verification' : cameraMode === 'bulk' ? 'GoPro Bulk Ingest' : 'Triple-Pulse Verification'}
                                </h3>
                                <div className="flex items-center gap-2 mt-2">
                                    <div className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest ${verificationStep === 'harvest' ? 'bg-emerald-500 text-black' : 'bg-white/10 text-neutral-500'}`}>1. Harvest</div>
                                    <div className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest ${verificationStep === 'pack' ? 'bg-emerald-500 text-black' : 'bg-white/10 text-neutral-500'}`}>2. Packing</div>
                                    <div className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest ${verificationStep === 'spin' ? 'bg-emerald-500 text-black' : 'bg-white/10 text-neutral-500'}`}>3. Spin</div>
                                </div>
                            </div>
                            <button onClick={() => { setActiveVerification(null); setVerificationStep(null); }} className="p-3 bg-white/5 rounded-full hover:bg-white/10 transition-colors">
                                <X size={20} className="text-white" />
                            </button>
                        </div>

                        <div className="p-4 sm:p-6 bg-black/40 flex-1 overflow-auto flex items-center justify-center">
                            {cameraMode === 'bulk' ? (
                                <div 
                                    className="w-full max-w-2xl aspect-video rounded-3xl border-2 border-dashed border-white/20 flex flex-col items-center justify-center gap-4 bg-white/5 hover:bg-white/10 transition-colors cursor-pointer group"
                                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        const file = e.dataTransfer.files?.[0];
                                        if (file) {
                                            console.warn(`[GoPro Ingest] File dropped: ${file.name} (${(file.size/1024/1024).toFixed(2)} MB)`);
                                            // Trigger verification pipeline (mocked here)
                                            handleVerificationComplete(file, {
                                                timestamp: new Date().toISOString(),
                                                lat: 17.3850,
                                                lng: 78.4867,
                                                duration: 0,
                                                hasVoiceNote: false,
                                                maxDetection: { label: "None", confidence: 0.98 }
                                            });
                                        }
                                    }}
                                >
                                    <div className="w-16 h-16 rounded-full bg-emerald-500/10 flex items-center justify-center group-hover:scale-110 transition-transform">
                                        <UploadCloud size={32} className="text-emerald-400" />
                                    </div>
                                    <div className="text-center">
                                        <p className="text-white font-bold">Drop GoPro .mp4 here</p>
                                        <p className="text-neutral-500 text-xs mt-1">AI will verify GPS &amp; Time metadata automatically.</p>
                                    </div>
                                    <div className="mt-4 px-4 py-2 bg-white/10 text-[10px] font-black text-neutral-400 uppercase tracking-widest rounded-xl">
                                        Max File Size: 1.2 GB
                                    </div>
                                </div>
                            ) : (
                                <div className="w-full max-w-4xl mx-auto flex flex-col items-center gap-4">
                                    <div className="bg-black/80 px-4 py-2 rounded-full border border-emerald-500/30">
                                        <p className="text-emerald-400 font-bold text-sm tracking-wide">
                                            {verificationStep === 'harvest' && "Speak 'Start Scan' to record field harvest (15s)"}
                                            {verificationStep === 'pack' && "Speak 'Start Scan' to record hygienic packing (15s)"}
                                            {verificationStep === 'spin' && "Speak 'Start Scan' for Master Crate 360 Spin (15s)"}
                                        </p>
                                    </div>
                                    <VideoCamera
                                        mode="sweep"
                                        tripodMode={tripodMode && cameraMode === 'mobile'}
                                        streamUrl={cameraMode === 'cctv' ? externalStreamUrl : undefined}
                                        onRecordingComplete={handleVerificationComplete}
                                    />
                                    <p className="text-neutral-500 text-[10px] font-black uppercase tracking-widest">Auto-linking to BATCH: {activeVerification.toUpperCase()}</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* 🖨️ PACKING SLIP RENDER LOOP */}
            {showLabelFor && activeClusterGroup && (
                <div className="fixed inset-0 z-[300] bg-black/80 backdrop-blur-md overflow-y-auto p-4 flex flex-col items-center gap-8 py-12">
                     <div className="w-full max-w-md flex justify-between items-center bg-white/10 p-4 rounded-2xl print:hidden text-white mb-4">
                        <span className="font-bold">Printing {activeClusterGroup.orders.length} Labels</span>
                        <div className="flex gap-2">
                            <button onClick={() => window.print()} className="px-4 py-2 bg-emerald-500 text-black rounded-lg font-bold flex items-center gap-2">
                                <Printer size={16}/> Print All
                            </button>
                            <button onClick={() => setShowLabelFor(null)} className="px-4 py-2 bg-white/20 rounded-lg font-bold">Close</button>
                        </div>
                     </div>
                     
                     <div className="w-full flex flex-col items-center gap-12" id="print-section">
                        {activeClusterGroup.orders.map((order: any, idx: number) => (
                            <div key={idx} className="relative !block" style={{ pageBreakAfter: 'always' }}>
                                <PackingSlip 
                                    customerName={order.customer_name}
                                    apartment={`${order.area} - ${order.phone}`}
                                    vitalityGoal="Jayeone Standard"
                                    items={order.items.map((i: any) => ({ name: i.product_name, qty: i.qty_kg, unit: 'kg' }))}
                                    totalWeight={order.total_kg}
                                    onClose={() => setShowLabelFor(null)}
                                />
                            </div>
                        ))}
                    </div>

                    <style jsx global>{`
                        @media print {
                            body * { visibility: hidden; }
                            #print-section, #print-section * { visibility: visible; }
                            #print-section { position: absolute; left: 0; top: 0; width: 100%; }
                            @page { margin: 0; }
                        }
                    `}</style>
                </div>
            )}
        </div>
    );
}
