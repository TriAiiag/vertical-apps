"use client";

interface DiagnosticSkeletonProps {
  diagnosticStep: "scanning" | "checking" | "finalizing" | "idle";
  farmerLanguage?: string;
}

// ─── ARBITER DIAGNOSTIC SKELETON (Sprint 1) ───────────────────────────
export function DiagnosticSkeleton({ diagnosticStep, farmerLanguage }: DiagnosticSkeletonProps) {
  if (diagnosticStep === "idle") return null;

  const isTelugu = farmerLanguage === "te";

  return (
    <div className="mx-5 w-full max-w-xs bg-white/5 border border-white/10 rounded-3xl p-6 space-y-4 animate-in fade-in zoom-in duration-300">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">Arbiter Engine</span>
        <div className="flex gap-1">
          <div className={`w-1.5 h-1.5 rounded-full ${diagnosticStep === "scanning" ? "bg-emerald-500 animate-pulse" : "bg-emerald-500/20"}`} />
          <div className={`w-1.5 h-1.5 rounded-full ${diagnosticStep === "checking" ? "bg-emerald-500 animate-pulse" : "bg-emerald-500/20"}`} />
          <div className={`w-1.5 h-1.5 rounded-full ${diagnosticStep === "finalizing" ? "bg-emerald-500 animate-pulse" : "bg-emerald-500/20"}`} />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <div className={`w-2 h-2 rounded-full ${diagnosticStep === "scanning" ? "bg-emerald-500" : "bg-neutral-700"}`} />
          <p className={`text-xs font-bold ${diagnosticStep === "scanning" ? "text-white" : "text-neutral-500"}`}>
            {isTelugu ? "పంటను స్కాన్ చేస్తున్నాను..." : "Scanning crop..."}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className={`w-2 h-2 rounded-full ${diagnosticStep === "checking" ? "bg-emerald-500" : "bg-neutral-700"}`} />
          <p className={`text-xs font-bold ${diagnosticStep === "checking" ? "text-white" : "text-neutral-500"}`}>
            {isTelugu ? "రక్షణ నియమాలను తనిఖీ చేస్తున్నాను..." : "Checking safety rules..."}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className={`w-2 h-2 rounded-full ${diagnosticStep === "finalizing" ? "bg-emerald-500" : "bg-neutral-700"}`} />
          <p className={`text-xs font-bold ${diagnosticStep === "finalizing" ? "text-white" : "text-neutral-500"}`}>
            {isTelugu ? "నివేదికను సిద్ధం చేస్తున్నాను..." : "Finalising report..."}
          </p>
        </div>
      </div>

      <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden">
        <div
          className="h-full bg-emerald-500 transition-all duration-500"
          style={{ width: diagnosticStep === "scanning" ? "33%" : diagnosticStep === "checking" ? "66%" : "95%" }}
        />
      </div>
    </div>
  );
}
