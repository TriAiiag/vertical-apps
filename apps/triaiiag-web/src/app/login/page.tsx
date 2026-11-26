"use client";

import { createClient } from '@/utils/supabase/client';
import { Github } from 'lucide-react';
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-8 shadow-sm">
        <div className="flex flex-col items-center mb-8">
          <h1 className="font-serif text-2xl font-bold text-foreground">Internal sign-in</h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Authenticate to access internal tooling.
          </p>
        </div>

        <button
          onClick={handleGithubLogin}
          disabled={loading}
          className="flex w-full items-center justify-center gap-3 rounded-md bg-primary px-4 py-3 font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
        >
          <Github className="h-5 w-5" aria-hidden="true" />
          {loading ? 'Connecting...' : 'Continue with GitHub'}
        </button>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Internal tool. Access is limited to authorised team members.
        </p>
      </div>
    </div>
  );
}
