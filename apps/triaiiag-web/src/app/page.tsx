import { Terminal, Code2, ShieldAlert, Cpu, Zap, Activity } from "lucide-react";

export default function Home() {
  return (
    <div className="min-h-screen">
      {/* Navigation */}
      <nav className="fixed top-0 w-full z-50 border-b border-border/50 bg-background/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="w-6 h-6 text-primary" />
            <span className="font-bold text-xl tracking-tight">TriAiiag</span>
          </div>
          <div className="flex gap-6 text-sm font-medium">
            <a href="#features" className="hover:text-primary transition-colors hidden sm:block">Architecture</a>
            <a href="#pricing" className="hover:text-primary transition-colors hidden sm:block">Pricing</a>
            <a href="/docs" className="hover:text-primary transition-colors">Docs</a>
            <a href="/login" className="bg-primary text-primary-foreground px-4 py-2 rounded-md hover:bg-primary/90 transition-all shadow-[0_0_15px_-3px_rgba(59,130,246,0.5)]">
              Get API Key
            </a>
          </div>
        </div>
      </nav>

      <main className="pt-24 pb-16">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 pb-24 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-medium mb-8 border border-primary/20">
            <Zap className="w-4 h-4" />
            Tripartite Engine v2.0 is live
          </div>
          <h1 className="text-5xl md:text-7xl font-extrabold tracking-tight mb-6 bg-clip-text text-transparent bg-gradient-to-b from-white to-white/60">
            The Enterprise <br className="hidden md:block"/> AI Orchestrator
          </h1>
          <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto mb-10">
            Route, secure, and scale your LLM infrastructure. Built for developers who need mathematically secure agent loops and instant multi-model fallbacks.
          </p>
          
          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center mb-16">
            <a href="/login" className="w-full sm:w-auto bg-primary text-primary-foreground px-8 py-3 rounded-md font-semibold hover:bg-primary/90 transition-all glow-effect text-center">
              Start Building for Free
            </a>
            <a href="/docs" className="w-full sm:w-auto bg-muted text-foreground px-8 py-3 rounded-md font-semibold hover:bg-muted/80 transition-all flex items-center justify-center gap-2 border border-border">
              <Terminal className="w-4 h-4" /> Read the Docs
            </a>
          </div>

          {/* Code Snippet */}
          <div className="max-w-3xl mx-auto text-left rounded-xl overflow-hidden border border-border bg-[#0d1117] shadow-2xl">
            <div className="flex items-center px-4 py-3 bg-[#161b22] border-b border-border">
              <div className="flex gap-2">
                <div className="w-3 h-3 rounded-full bg-red-500/80"></div>
                <div className="w-3 h-3 rounded-full bg-yellow-500/80"></div>
                <div className="w-3 h-3 rounded-full bg-green-500/80"></div>
              </div>
              <span className="ml-4 text-xs font-mono text-muted-foreground">terminal</span>
            </div>
            <div className="p-4 overflow-x-auto">
              <pre className="text-sm font-mono leading-relaxed text-gray-300">
                <span className="text-pink-400">curl</span> -X POST https://api.triaiiag.com/v1/orchestrate \<br/>
                {"  "}-H <span className="text-green-300">"Authorization: Bearer YOUR_API_KEY"</span> \<br/>
                {"  "}-H <span className="text-green-300">"Content-Type: application/json"</span> \<br/>
                {"  "}-d <span className="text-yellow-300">{'\'{"messages": [{"role": "user", "content": "Write a secure python script"}]}\''}</span>
              </pre>
            </div>
          </div>
        </section>

        {/* Features / Bento */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24">
          <div className="mb-16">
            <h2 className="text-3xl font-bold mb-4">FAANG-Grade Architecture</h2>
            <p className="text-muted-foreground">The Tripartite Loop catches bugs human developers miss.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="col-span-1 md:col-span-2 bg-muted/30 border border-border rounded-2xl p-8 hover:border-primary/50 transition-colors">
              <Activity className="w-8 h-8 text-primary mb-4" />
              <h3 className="text-xl font-bold mb-2">The Tripartite Loop</h3>
              <p className="text-muted-foreground">Planner generates. Reviewer audits. Red Team attacks. Skeptic finds blind spots.</p>
            </div>
            <div className="col-span-1 bg-muted/30 border border-border rounded-2xl p-8 hover:border-primary/50 transition-colors">
              <ShieldAlert className="w-8 h-8 text-red-400 mb-4" />
              <h3 className="text-xl font-bold mb-2">E2B Sandboxing</h3>
              <p className="text-muted-foreground">Ephemeral microVMs with strict AST-parsing and egress isolation.</p>
            </div>
            <div className="col-span-1 bg-muted/30 border border-border rounded-2xl p-8 hover:border-primary/50 transition-colors">
              <Cpu className="w-8 h-8 text-blue-400 mb-4" />
              <h3 className="text-xl font-bold mb-2">Model Routing</h3>
              <p className="text-muted-foreground">Unified fallback abstraction. Routes requests to Gemini, Claude, or DeepSeek transparently.</p>
            </div>
            <div className="col-span-1 md:col-span-2 bg-muted/30 border border-border rounded-2xl p-8 hover:border-primary/50 transition-colors">
              <Code2 className="w-8 h-8 text-green-400 mb-4" />
              <h3 className="text-xl font-bold mb-2">Supabase JWT & Semantic Caching</h3>
              <p className="text-muted-foreground">Tenant-isolated Row Level Security combined with semantic dead-lock detection.</p>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold mb-4">Simple, Scalable Pricing</h2>
            <p className="text-muted-foreground">Start building immediately. Scale when you hit production.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="bg-background border border-border rounded-2xl p-8 flex flex-col">
              <h3 className="text-xl font-bold mb-2">Developer</h3>
              <div className="text-4xl font-extrabold mb-2">$0<span className="text-lg text-muted-foreground font-normal">/mo</span></div>
              <p className="text-sm text-muted-foreground mb-6">Perfect for side projects and evaluating the API.</p>
              <ul className="space-y-3 mb-8 flex-1 text-sm text-gray-300">
                <li className="flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-primary"></div> 100 requests / month</li>
                <li className="flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-primary"></div> Standard models</li>
              </ul>
              <a href="/login" className="w-full bg-muted text-foreground py-2 rounded-md hover:bg-muted/80 transition-colors border border-border text-center block">
                Get API Key
              </a>
            </div>

            <div className="bg-muted/20 border border-primary/50 rounded-2xl p-8 flex flex-col relative glow-effect">
              <div className="absolute top-0 right-8 transform -translate-y-1/2 bg-primary text-primary-foreground text-xs font-bold px-3 py-1 rounded-full">COMING SOON</div>
              <h3 className="text-xl font-bold mb-2 text-primary">Pro</h3>
              <div className="text-4xl font-extrabold mb-2">$99<span className="text-lg text-muted-foreground font-normal">/mo</span></div>
              <p className="text-sm text-muted-foreground mb-6">For startups and production-ready applications.</p>
              <ul className="space-y-3 mb-8 flex-1 text-sm text-gray-300">
                <li className="flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-primary"></div> 50,000 requests / month</li>
                <li className="flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-primary"></div> Priority Model Routing (Claude 3.5)</li>
              </ul>
              <button className="w-full bg-primary text-primary-foreground py-2 rounded-md hover:bg-primary/90 transition-colors">
                Join Waitlist
              </button>
            </div>

            <div className="bg-background border border-border rounded-2xl p-8 flex flex-col">
              <h3 className="text-xl font-bold mb-2">Enterprise</h3>
              <div className="text-4xl font-extrabold mb-2">Custom</div>
              <p className="text-sm text-muted-foreground mb-6">For large teams requiring on-premise deployments.</p>
              <ul className="space-y-3 mb-8 flex-1 text-sm text-gray-300">
                <li className="flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-primary"></div> Unlimited requests</li>
                <li className="flex items-center gap-2"><div className="w-1.5 h-1.5 rounded-full bg-primary"></div> VPC & On-Prem Deployment</li>
              </ul>
              <button className="w-full bg-muted text-foreground py-2 rounded-md hover:bg-muted/80 transition-colors border border-border">
                Contact Sales
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
