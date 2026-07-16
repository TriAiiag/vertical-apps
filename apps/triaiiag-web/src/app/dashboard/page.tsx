import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import { Key, Activity, Copy, LogOut, Code2, ShieldCheck } from 'lucide-react';
import crypto from 'crypto';
import ApiKeyManager from './ApiKeyManager';

export default async function Dashboard() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: usageData } = await supabase
    .from('llm_usage_events')
    .select('tokens_used')
    .eq('user_id', user.id);
  
  const tokensUsed = usageData?.reduce((acc, curr) => acc + Number(curr.tokens_used), 0) || 0;
  const tokenLimit = 500000;
  const progress = (tokensUsed / tokenLimit) * 100;

  const { data: initialKeys } = await supabase
    .from('api_keys')
    .select('id, name, prefix, created_at, revoked')
    .order('created_at', { ascending: false });

  return (
    <div className="min-h-screen bg-background">
      {/* Navigation */}
      <nav className="border-b border-border/50 bg-background/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Code2 className="w-6 h-6 text-primary" />
            <span className="font-bold text-xl tracking-tight">Developer Dashboard</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground hidden sm:block">{user.email}</span>
            <form action="/auth/signout" method="post">
              <button className="text-sm text-red-400 hover:text-red-300 flex items-center gap-1 transition-colors">
                <LogOut className="w-4 h-4" /> Sign out
              </button>
            </form>
          </div>
        </div>
      </nav>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="mb-10">
          <h1 className="text-3xl font-bold mb-2">Welcome back.</h1>
          <p className="text-muted-foreground">Manage your TriAiiag API keys and monitor your Tripartite Loop token usage.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          {/* API Key Manager */}
          <ApiKeyManager initialKeys={initialKeys || []} />

          {/* Quota Section */}
          <div className="col-span-1 border border-border rounded-xl p-6 bg-[#0a0a0a] shadow-lg">
            <div className="flex items-center gap-2 mb-4">
              <Activity className="w-5 h-5 text-blue-400" />
              <h2 className="text-lg font-bold">Usage Quota</h2>
            </div>
            <div className="mb-2 flex justify-between items-end">
              <span className="text-2xl font-bold">{tokensUsed.toLocaleString()}</span>
              <span className="text-sm text-muted-foreground mb-1">/ {tokenLimit.toLocaleString()} tokens</span>
            </div>
            
            {/* Progress bar */}
            <div className="w-full bg-muted rounded-full h-2 mb-4 overflow-hidden">
              <div 
                className="bg-primary h-2 rounded-full shadow-[0_0_10px_rgba(59,130,246,0.8)]" 
                style={{ width: `${progress}%` }}
              ></div>
            </div>
            <p className="text-xs text-muted-foreground text-center">
              Free Tier resets in 12 days.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
