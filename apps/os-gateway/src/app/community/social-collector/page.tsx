import { SocialKnowledgeCollector } from "@/app/admin/social-collector";

export default function SocialCollectorPage() {
  return (
    <div className="container mx-auto py-8 px-4">
      <div className="mb-8">
        <h1 className="text-3xl font-black text-white mb-2">Social Knowledge Collector</h1>
        <p className="text-neutral-500">
          Harvesting farming wisdom from the global internet using social proof validation.
        </p>
      </div>
      
      <SocialKnowledgeCollector />
      
      <div className="mt-12 p-6 bg-white/[0.02] border border-white/[0.06] rounded-3xl">
        <h2 className="text-lg font-bold text-white mb-3">How it works</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-neutral-400">
          <div>
            <p className="text-red-400 font-bold mb-1">1. Global Search</p>
            <p>We crawl YouTube and farming forums across 6 languages (Telugu, Hindi, English, etc.) for specific remedies.</p>
          </div>
          <div>
            <p className="text-red-400 font-bold mb-1">2. Social Verification</p>
            <p>We look for high like-to-view ratios and "tried it, worked" comments from real farmers in the discussion.</p>
          </div>
          <div>
            <p className="text-red-400 font-bold mb-1">3. Convergence</p>
            <p>If independent sources describe the same remedy, it gains high trust even before our own field trials.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
