"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  User, 
  MapPin, 
  Sprout, 
  CheckCircle2, 
  ChevronRight, 
  ChevronLeft, 
  Navigation, 
  Play, 
  Square,
  Globe,
  Loader2,
  ShoppingBag,
  ShieldCheck
} from 'lucide-react';
import { getSupabaseBrowserClient } from "@/lib/supabase"; 
import { 
  simplifyPolygon, 
  validatePolygon, 
  calculateAreaAcres, 
  checkBatteryBeforeWalk, 
  handleGPSError,
  generateIdempotencyKey,
  Coordinate 
} from '@/lib/geo/geometry-utils';

let wakeLock: any = null;

async function acquireWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            wakeLock = await (navigator as any).wakeLock.request('screen');
        }
    } catch (err) {
        console.warn('[Onboard] Wake Lock unavailable:', err);
    }
}

function releaseWakeLock() {
    if (wakeLock) {
        wakeLock.release();
        wakeLock = null;
    }
}

const STEPS = [
  { id: 'identity', title: 'Identity', icon: User },
  { id: 'crops', title: 'Crops', icon: Sprout },
  { id: 'boundary', title: 'Boundary', icon: MapPin },
  { id: 'sell', title: 'Sell', icon: ShoppingBag },
  { id: 'review', title: 'Ready', icon: CheckCircle2 },
];

const JAYEONE_CROPS = [
  "Banana", "Citrus", "Papaya", "Custard Apple", "Watermelon",
  "Coriander (Kothimeera)", "Rosella (Gongura)", "Amaranth (Thotakura)",
  "Drumstick (Munagakaya)", "Brinjal (Vankaya)", "Tomato", "Mirchi (Green Chilli)"
];

const OnboardingPage = () => {
  const [currentStep, setCurrentStep] = useState(0);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    language: 'telugu',
    selectedCrops: [] as string[],
    plotBoundary: [] as {lat: number, lng: number}[],
    experience: '',
    auto_list_products: false
  });
  const [isWalking, setIsWalking] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string | null>(null);
  const [batteryWarning, setBatteryWarning] = useState<string | null>(null);
  const watchId = useRef<number | null>(null);

  const nextStep = () => setCurrentStep(prev => Math.min(prev + 1, STEPS.length - 1));
  const prevStep = () => setCurrentStep(prev => Math.max(prev - 1, 0));

  const toggleCrop = (crop: string) => {
    setFormData(prev => ({
      ...prev,
      selectedCrops: prev.selectedCrops.includes(crop)
        ? prev.selectedCrops.filter(c => c !== crop)
        : [...prev.selectedCrops, crop]
    }));
  };

  const startBoundaryWalk = async () => {
    setGpsErrorMsg(null);
    setBatteryWarning(null);

    if (!navigator.geolocation) {
      setGpsErrorMsg("Geolocation is not supported by your browser");
      return;
    }

    // 🔋 Battery Pre-Check (< 15% warning)
    const batt = await checkBatteryBeforeWalk();
    if (batt.warning) {
      setBatteryWarning(batt.warning);
    }

    // 🔒 Acquire Wake Lock to prevent screen sleep during walk
    await acquireWakeLock();
    setIsWalking(true);

    // 🛡️ BATTERY PROTECTION: Auto-stop after 10 minutes
    setTimeout(() => {
        if (watchId.current !== null) stopBoundaryWalk();
    }, 10 * 60 * 1000);

    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        // 🔒 FIX 1: Accuracy threshold <= 15m (rural plot accuracy sweet spot)
        if (pos.coords.accuracy && pos.coords.accuracy > 15) {
            console.warn(`[Onboard] Low accuracy ping discarded (${Math.round(pos.coords.accuracy)}m > 15m threshold)`);
            return;
        }

        const newPoint = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setFormData(prev => ({
          ...prev,
          plotBoundary: [...prev.plotBoundary, newPoint]
        }));
      },
      (err) => {
        const friendlyMsg = handleGPSError(err);
        setGpsErrorMsg(friendlyMsg);
        console.error("[Onboard] Geolocation error:", err);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const stopBoundaryWalk = () => {
    if (watchId.current !== null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    setIsWalking(false);
    releaseWakeLock();
  };

  useEffect(() => {
    return () => {
        if (watchId.current !== null) {
            navigator.geolocation.clearWatch(watchId.current);
        }
        releaseWakeLock();
    };
  }, []);

  const handleSubmit = async () => {
    setIsSubmitting(true);
    try {
        const idempotencyKey = generateIdempotencyKey(formData.phone, formData.plotBoundary);
        const response = await fetch('/api/onboard', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ...formData,
                idempotencyKey,
            })
        });

        if (response.ok) {
            const data = await response.json();
            localStorage.setItem('jayeone_farmer_id', data.farmer_id);
            console.warn("Farmer registered successfully! Welcome to Jayeone OS.");
            window.location.href = '/';
        } else {
            const err = await response.json();
            console.warn(`Registration failed: ${err.error || 'Server error'}`);
        }
    } catch (err) {
        console.error(err);
        console.warn("Connectivity error. Please try again.");
    } finally {
        setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-emerald-500/30">
      {/* Premium Header */}
      <div className="fixed top-0 left-0 w-full p-6 flex justify-between items-center z-50 bg-gradient-to-b from-black/80 to-transparent backdrop-blur-sm">
        <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-emerald-500 flex items-center justify-center">
                <Navigation className="w-5 h-5 text-black" />
            </div>
            <span className="text-xl font-bold tracking-tight text-emerald-400">JAYEONE <span className="text-white/40 font-light">OS</span></span>
        </div>
        <div className="flex items-center gap-4">
            {STEPS.map((step, idx) => (
                <div key={step.id} className={`flex items-center gap-2 transition-all duration-500 ${idx === currentStep ? 'opacity-100 scale-100' : 'opacity-40 scale-90'}`}>
                    <step.icon className={`w-5 h-5 ${idx <= currentStep ? 'text-emerald-400' : 'text-white'}`} />
                    <span className={`text-xs font-medium uppercase tracking-widest hidden md:block ${idx === currentStep ? 'text-white' : 'text-white/40'}`}>
                        {step.title}
                    </span>
                </div>
            ))}
        </div>
      </div>

      <main className="pt-32 pb-24 px-6 max-w-2xl mx-auto">
        <div className="relative">
          {/* STEP 1: IDENTITY */}
          {currentStep === 0 && (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-8 duration-700">
              <div className="space-y-2">
                <h1 className="text-4xl font-bold bg-gradient-to-r from-white to-white/40 bg-clip-text text-transparent">Welcome, Master Farmer.</h1>
                <p className="text-white/60 text-lg">Let's initialize your presence on the sovereign network.</p>
              </div>

              <div className="space-y-6">
                <div className="space-y-2 group">
                  <label className="text-xs font-bold uppercase tracking-widest text-emerald-400/70 group-focus-within:text-emerald-400">Full Name</label>
                  <input 
                    type="text" 
                    placeholder="Enter your name" 
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 outline-none focus:border-emerald-500/50 focus:bg-white/[0.07] transition-all text-xl"
                    value={formData.name}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                  />
                </div>

                <div className="space-y-2 group">
                  <label className="text-xs font-bold uppercase tracking-widest text-emerald-400/70 group-focus-within:text-emerald-400">WhatsApp Phone</label>
                  <input 
                    type="tel" 
                    placeholder="+91 ..." 
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 outline-none focus:border-emerald-500/50 focus:bg-white/[0.07] transition-all text-xl"
                    value={formData.phone}
                    onChange={(e) => setFormData({...formData, phone: e.target.value})}
                  />
                </div>

                <div className="space-y-2 group">
                  <label className="text-xs font-bold uppercase tracking-widest text-emerald-400/70 group-focus-within:text-emerald-400 text-center block">Communication Language</label>
                  <div className="grid grid-cols-2 gap-4">
                    {['Telugu', 'English'].map(lang => (
                        <button 
                            key={lang}
                            onClick={() => setFormData({...formData, language: lang.toLowerCase()})}
                            className={`py-3 rounded-xl border transition-all flex items-center justify-center gap-2 ${formData.language === lang.toLowerCase() ? 'bg-emerald-500 border-emerald-500 text-black font-bold' : 'bg-white/5 border-white/10 text-white hover:bg-white/10'}`}
                        >
                            <Globe className="w-4 h-4" />
                            {lang}
                        </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: CROPS */}
          {currentStep === 1 && (
            <div className="space-y-8 animate-in fade-in slide-in-from-right-8 duration-700">
              <div className="space-y-2">
                <h1 className="text-4xl font-bold bg-gradient-to-r from-white to-white/40 bg-clip-text text-transparent">Crop Intelligence.</h1>
                <p className="text-white/60 text-lg">Select the life-forms currently under your guardianship.</p>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {JAYEONE_CROPS.map(crop => {
                  const isSelected = formData.selectedCrops.includes(crop);
                  return (
                    <div key={crop} className={`p-1 rounded-2xl border transition-all ${isSelected ? 'bg-emerald-500/10 border-emerald-500/50' : 'bg-white/5 border-white/10'}`}>
                      <button 
                          onClick={() => toggleCrop(crop)}
                          className={`w-full p-4 text-left flex justify-between items-center`}
                      >
                          <div className={`text-sm font-bold ${isSelected ? 'text-emerald-400' : 'text-white/60'}`}>{crop}</div>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                      </button>
                      
                      {isSelected && (
                        <div className="px-4 pb-4 animate-in fade-in slide-in-from-top-2">
                          <label className="text-[10px] font-black uppercase tracking-[0.2em] text-white/40 mb-2 block">Planting Date</label>
                          <input 
                            type="date"
                            className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:border-emerald-500/50 outline-none"
                            onChange={(e) => {
                              const dates = { ...(formData as any).crop_planting_dates || {} };
                              dates[crop] = e.target.value;
                              setFormData({ ...formData, crop_planting_dates: dates } as any);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 3: BOUNDARY WALK */}
          {currentStep === 2 && (
            <div className="space-y-8 animate-in fade-in slide-in-from-right-8 duration-700">
              <div className="space-y-2">
                <h1 className="text-4xl font-bold bg-gradient-to-r from-white to-white/40 bg-clip-text text-transparent">Fence Walker.</h1>
                <p className="text-white/60 text-lg">Walk the perimeter of your plot to define its sovereign boundaries.</p>
              </div>

              <div className="relative aspect-square w-full max-w-sm mx-auto bg-white/5 rounded-full flex items-center justify-center border border-dashed border-white/10">
                <div className={`absolute inset-4 rounded-full border border-emerald-500/30 transition-all duration-1000 ${isWalking ? 'animate-ping' : ''}`} />
                <div className="z-10 text-center space-y-4">
                    {isWalking ? (
                        <div className="space-y-2">
                            <div className="text-4xl font-mono text-emerald-400">{formData.plotBoundary.length}</div>
                            <div className="text-xs uppercase tracking-widest text-white/40">Points Recorded</div>
                        </div>
                    ) : (
                        <div className="text-white/40">Ready for acquisition</div>
                    )}
                </div>

                {/* Simulated Path Visualization (Simplified) */}
                <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-40">
                    <polyline 
                        points={formData.plotBoundary.map((p, i) => `${150 + (p.lng%1)*10000},${150 + (p.lat%1)*10000}`).join(' ')} 
                        fill="none" stroke="#10b981" strokeWidth="2"
                    />
                </svg>
              </div>

              <div className="flex justify-center">
                {!isWalking ? (
                    <button 
                        onClick={startBoundaryWalk}
                        className="flex items-center gap-3 bg-emerald-500 text-black px-10 py-5 rounded-full font-bold text-xl hover:scale-105 active:scale-95 transition-all shadow-xl shadow-emerald-500/20"
                    >
                        <Play className="w-6 h-6 fill-black" />
                        Start Walking
                    </button>
                ) : (
                    <button 
                        onClick={stopBoundaryWalk}
                        className="flex items-center gap-3 bg-red-500 text-white px-10 py-5 rounded-full font-bold text-xl hover:scale-105 active:scale-95 transition-all shadow-xl shadow-red-500/20"
                    >
                        <Square className="w-6 h-6 fill-white" />
                        Capture Edge
                    </button>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: SELL PREFERENCE */}
          {currentStep === 3 && (
            <div className="space-y-8 animate-in fade-in slide-in-from-right-8 duration-700">
              <div className="space-y-2">
                <h1 className="text-4xl font-bold bg-gradient-to-r from-white to-white/40 bg-clip-text text-transparent">Commerce.</h1>
                <p className="text-white/60 text-lg">Set your preferences for the sovereign marketplace.</p>
              </div>

              <div className="space-y-6">
                <button 
                  onClick={() => setFormData({...formData, auto_list_products: !formData.auto_list_products})}
                  className={`w-full p-6 rounded-3xl border transition-all text-left flex gap-4 ${formData.auto_list_products ? 'bg-emerald-500/10 border-emerald-500' : 'bg-white/5 border-white/10'}`}
                >
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${formData.auto_list_products ? 'bg-emerald-500 text-black' : 'bg-white/10 text-white/40'}`}>
                    <ShoppingBag className="w-6 h-6" />
                  </div>
                  <div className="flex-1">
                    <p className="font-bold text-lg">Auto-List Crops</p>
                    <p className="text-sm text-white/40 leading-relaxed">Automatically list my crops for sale on Jayeone Market after each healthy AI scan. I will set the final price manually.</p>
                  </div>
                  <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center mt-1 transition-all ${formData.auto_list_products ? 'bg-emerald-500 border-emerald-500' : 'border-white/20'}`}>
                    {formData.auto_list_products && <CheckCircle2 className="w-4 h-4 text-black" />}
                  </div>
                </button>

                <div className="p-6 rounded-3xl bg-white/5 border border-white/10 space-y-4">
                  <div className="flex items-center gap-2 text-emerald-400">
                    <ShieldCheck size={18} />
                    <span className="text-xs font-bold uppercase tracking-widest">Sovereign Guarantee</span>
                  </div>
                  <p className="text-xs text-white/40 leading-relaxed">By enabling this, your produce receives the "AI-scanned" badge, increasing trust and value for customers in your cluster.</p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: REVIEW */}
          {currentStep === 4 && (
            <div className="space-y-8 animate-in fade-in slide-in-from-right-8 duration-700">
              <div className="space-y-2">
                <h1 className="text-4xl font-bold bg-gradient-to-r from-white to-white/40 bg-clip-text text-transparent">Verification.</h1>
                <p className="text-white/60 text-lg">Confirm your digital farm identity.</p>
              </div>

              <div className="bg-white/5 border border-white/10 rounded-3xl p-8 space-y-6">
                <div className="flex justify-between items-end border-b border-white/5 pb-4">
                    <div>
                        <div className="text-xs uppercase tracking-widest text-white/40">Farmer</div>
                        <div className="text-2xl font-bold">{formData.name || 'Master Farmer'}</div>
                    </div>
                    <div className="text-right">
                        <div className="text-xs uppercase tracking-widest text-white/40">Phone</div>
                        <div className="text-lg font-mono text-emerald-400">{formData.phone}</div>
                    </div>
                </div>

                <div>
                    <div className="text-xs uppercase tracking-widest text-white/40 mb-2">Crops Guarded</div>
                    <div className="flex flex-wrap gap-2">
                        {formData.selectedCrops.map(c => (
                            <span key={c} className="bg-emerald-500/10 text-emerald-400 text-xs px-3 py-1 rounded-full border border-emerald-500/20">{c}</span>
                        ))}
                    </div>
                </div>

                <div className="flex justify-between items-center bg-black/40 p-4 rounded-2xl border border-white/5">
                    <div className="flex items-center gap-3">
                        <MapPin className="w-5 h-5 text-emerald-500" />
                        <span className="text-sm font-medium">Boundary Polygon</span>
                    </div>
                    <span className="text-xs font-mono text-white/40">{formData.plotBoundary.length} data points</span>
                </div>

                <div className="flex justify-between items-center bg-black/40 p-4 rounded-2xl border border-white/5">
                    <div className="flex items-center gap-3">
                        <ShoppingBag className="w-5 h-5 text-emerald-500" />
                        <span className="text-sm font-medium">Auto-List Crops</span>
                    </div>
                    <span className={`text-xs font-bold uppercase ${formData.auto_list_products ? 'text-emerald-400' : 'text-white/20'}`}>
                        {formData.auto_list_products ? 'Enabled' : 'Disabled'}
                    </span>
                </div>
              </div>

              <button 
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="w-full bg-emerald-500 text-black py-5 rounded-2xl font-bold text-xl hover:scale-[1.02] active:scale-[0.98] transition-all shadow-2xl shadow-emerald-500/30 flex items-center justify-center gap-3"
              >
                {isSubmitting ? <Loader2 className="w-6 h-6 animate-spin" /> : 'Finalize Profile'}
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Navigation Footer */}
      <footer className="fixed bottom-0 left-0 w-full p-6 border-t border-white/5 bg-black/80 backdrop-blur-md z-40">
        <div className="max-w-2xl mx-auto flex justify-between gap-4">
            <button 
                onClick={prevStep}
                disabled={currentStep === 0}
                className="flex-[1] flex items-center justify-center gap-2 py-4 rounded-2xl bg-white/5 text-white/60 hover:bg-white/10 disabled:opacity-0 transition-all"
            >
                <ChevronLeft className="w-5 h-5" />
                Back
            </button>
            <button 
                onClick={nextStep}
                disabled={currentStep === STEPS.length - 1}
                className="flex-[2] flex items-center justify-center gap-2 py-4 rounded-2xl bg-white/10 text-white font-bold hover:bg-white/20 disabled:opacity-0 transition-all uppercase tracking-widest text-sm"
            >
                Next Step
                <ChevronRight className="w-5 h-5" />
            </button>
        </div>
      </footer>

      <style jsx global>{`
        @keyframes ping {
            75%, 100% {
                transform: scale(2);
                opacity: 0;
            }
        }
        .animate-ping {
            animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;
        }
      `}</style>
    </div>
  );
};

export default OnboardingPage;
