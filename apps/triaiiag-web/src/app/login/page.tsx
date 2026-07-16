"use client";

import { createClient } from '@/utils/supabase/client';
import { Github, Code2 } from 'lucide-react';
import { useState } from 'react';

export default function Login() {
  const [loading, setLoading] = useState(false);

  const handleGithubLogin = async () => {
    setLoading(true);
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background p-4">
      <div className="w-full max-w-md border border-border rounded-2xl p-8 bg-[#0a0a0a] shadow-2xl relative overflow-hidden">
        {/* Glow effect */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-32 bg-primary/20 blur-[100px] rounded-full pointer-events-none"></div>
        
        <div className="flex flex-col items-center mb-8">
          <Code2 className="w-12 h-12 text-primary mb-4" />
          <h1 className="text-3xl font-bold mb-2">Developer Login</h1>
          <p className="text-muted-foreground text-center text-sm">
            Authenticate to access your API keys and token quotas.
          </p>
        </div>

        <button
          onClick={handleGithubLogin}
          disabled={loading}
          className="w-full bg-foreground text-background flex items-center justify-center gap-3 py-3 rounded-md font-semibold hover:bg-foreground/90 transition-all disabled:opacity-50"
        >
          <Github className="w-5 h-5" />
          {loading ? 'Connecting...' : 'Continue with GitHub'}
        </button>

        <p className="text-xs text-muted-foreground text-center mt-6">
          By continuing, you agree to the TriAiiag Terms of Service and Privacy Policy.
        </p>
      </div>
    </div>
  );
}
