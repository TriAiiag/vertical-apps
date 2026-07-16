import { FarmSoundRecorder } from "@/components/farmer/soil-recorder";

export default function SoilCheckPage() {
  return (
    <div className="container mx-auto py-8 px-4 max-w-lg">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-black text-white mb-2">Sound of Soil</h1>
        <p className="text-neutral-500">
          Acoustic biodiversity check for natural farming certificate.
        </p>
      </div>
      
      {/* 
          In a real implementaton, we would fetch the farmId and coordinates 
          from the logged-in user profile. Using demo farm.
      */}
      <FarmSoundRecorder 
        farmId="demo-farm"
        farmName="Natural Farm"
        farmLat={17.3850}
        farmLng={78.4867}
      />
      
      <div className="mt-8 p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl">
        <p className="text-emerald-400 text-xs text-center font-bold">
          🛡️ Privacy Note: Processing happens on-device first to detect fraud. 
          Only biodiversity signals are sent for AI analysis.
        </p>
      </div>
    </div>
  );
}
