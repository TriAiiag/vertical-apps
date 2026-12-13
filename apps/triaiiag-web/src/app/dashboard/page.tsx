import type { Metadata } from "next";
import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import { Activity, LogOut } from 'lucide-react';
import ApiKeyManager from './ApiKeyManager';

export const metadata: Metadata = {
  title: "Internal tools",
  description: "",
  robots: { index: false, follow: false },
};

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

  const { data: initialKeys } = await supabase
    .from('api_keys')
    .select('id, name, prefix, created_at, revoked')
    .order('created_at', { ascending: false });

  return (
    <div className="min-h-screen bg-background">
      {/* Internal tool navigation */}
      <nav className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <span className="font-serif text-xl font-bold tracking-tight text-foreground">Internal tools</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden text-sm text-muted-foreground sm:block">{user.email}</span>
            <form action="/auth/signout" method="post">
              <button className="flex min-h-[44px] items-center gap-1 rounded-md px-2 text-sm text-clay transition-colors hover:opacity-80">
                <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
              </button>
            </form>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-10">
          <h1 className="text-3xl font-bold text-foreground">Welcome back.</h1>
          <p className="mt-2 text-muted-foreground">Internal API-console tools for the TriAiiag team.</p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3 mb-8">
          {/* API Key Manager */}
          <ApiKeyManager initialKeys={initialKeys || []} />

          {/* Internal usage readout */}
          <div className="col-span-1 rounded-xl border border-border bg-surface p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-2">
              <Activity className="h-5 w-5 text-secondary" aria-hidden="true" />
              <h2 className="text-lg font-bold text-foreground">Token usage</h2>
            </div>
            <div className="mb-2 flex items-end justify-between">
              <span className="text-2xl font-bold text-foreground">{tokensUsed.toLocaleString()}</span>
              <span className="mb-1 text-sm text-muted-foreground">tokens recorded</span>
            </div>
            <p className="mt-4 text-center text-xs text-muted-foreground">
              Internal console data.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
