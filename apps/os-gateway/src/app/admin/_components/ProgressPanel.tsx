import { Loader2, CheckCircle } from "lucide-react";

interface ProgressPanelProps {
  stage: "searching" | "analyzing";
  progress: string[];
}

export function ProgressPanel({ stage, progress }: ProgressPanelProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Loader2 size={14} className="text-red-400 animate-spin shrink-0" />
        <p className="text-red-400 font-black text-xs uppercase tracking-widest">
          {stage === "searching" ? "Searching..." : "Analyzing signals..."}
        </p>
      </div>
      <div className="space-y-2">
        {progress.map((p, i) => (
          <div key={i} className="flex items-start gap-2">
            <CheckCircle size={11} className="text-emerald-500 mt-0.5 shrink-0" />
            <p className="text-neutral-400 text-[11px] leading-relaxed">{p}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
