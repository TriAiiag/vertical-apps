"use client"

import { useEffect, useState } from "react";
import { User } from "lucide-react";
import Link from "next/link";
import { getSupabase } from "../../lib/supabase";

export function AuthButton() {
    const [user, setUser] = useState<{ phone?: string; email?: string } | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const supabase = getSupabase();

        // Check initial session
        supabase.auth.getSession().then(({ data: { session } }) => {
            setUser(session?.user ? { phone: session.user.phone, email: session.user.email } : null);
            setLoading(false);
        });

        // Listen for auth changes
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            setUser(session?.user ? { phone: session.user.phone, email: session.user.email } : null);
        });

        return () => subscription.unsubscribe();
    }, []);

    if (loading) return null;

    if (user) {
        return (
            <Link
                href="/account"
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold tracking-wider hover:bg-emerald-500/20 transition-all group"
            >
                <div className="w-6 h-6 rounded-full bg-emerald-500/30 flex items-center justify-center">
                    <User size={12} className="text-emerald-400" />
                </div>
                <span className="hidden sm:inline">{user.phone?.slice(-4) || user.email?.split('@')[0] || 'Account'}</span>
            </Link>
        );
    }

    return (
        <Link
            href="/login"
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/[0.05] border border-white/10 text-neutral-300 text-xs font-semibold tracking-wider hover:bg-white/[0.08] hover:text-white transition-all"
        >
            <User size={14} />
            <span>Login</span>
        </Link>
    );
}
