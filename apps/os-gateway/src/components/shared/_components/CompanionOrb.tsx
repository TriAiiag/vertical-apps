import { CompanionState } from "../_utils/farm-companion.utils";

// ─── ANIMATED ORB ─────────────────────────────────────────────────────
export function CompanionOrb({ state }: { state: CompanionState }) {
  const pulseClass = {
    sleeping: "animate-pulse opacity-40",
    listening: "animate-ping scale-110",
    thinking: "animate-spin opacity-80",
    speaking: "animate-bounce",
    idle: "opacity-90",
  }[state];

  const colorClass = {
    sleeping: "from-neutral-700 to-neutral-800",
    listening: "from-red-500 to-rose-600",
    thinking: "from-amber-400 to-orange-500",
    speaking: "from-emerald-400 to-teal-500",
    idle: "from-emerald-500 to-teal-600",
  }[state];

  const icon = {
    sleeping: "💤",
    listening: "🎙️",
    thinking: "🌿",
    speaking: "🔊",
    idle: "🌱",
  }[state];

  return (
    <div className="relative flex items-center justify-center w-36 h-36">
      {/* Outer ring */}
      <div className={`absolute inset-0 rounded-full bg-gradient-to-br ${colorClass} opacity-20 ${state === "listening" ? "animate-ping" : ""}`} />
      {/* Middle ring */}
      <div className={`absolute inset-3 rounded-full bg-gradient-to-br ${colorClass} opacity-30 ${state === "speaking" ? "animate-pulse" : ""}`} />
      {/* Core orb */}
      <div className={`relative w-20 h-20 rounded-full bg-gradient-to-br ${colorClass} flex items-center justify-center shadow-2xl text-3xl ${pulseClass}`}>
        {icon}
      </div>
      {/* Sound waves when speaking */}
      {state === "speaking" && (
        <>
          <div className="absolute inset-[-8px] rounded-full border-2 border-emerald-400/30 animate-ping" style={{ animationDelay: "0ms" }} />
          <div className="absolute inset-[-16px] rounded-full border border-emerald-400/20 animate-ping" style={{ animationDelay: "150ms" }} />
          <div className="absolute inset-[-24px] rounded-full border border-emerald-400/10 animate-ping" style={{ animationDelay: "300ms" }} />
        </>
      )}
    </div>
  );
}
