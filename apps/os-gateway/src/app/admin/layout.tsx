import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSupabaseServerClient, verifyAdminSession } from '@/lib/security/route-guards';
import AdminLayoutClient from './admin-layout-client';

import { cache } from 'react';

const ADMIN_SESSION_COOKIE = "jayeone_admin_session";

const getAdminProfile = cache(async () => {
    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();
    return { user, profile };
});

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    let isAdmin = false;
    let authMethod: 'legacy' | 'supabase' = 'legacy';
    
    // 1. Check Legacy Signed Cookie
    const cookieStore = await cookies();
    const legacyCookie = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    if (await verifyAdminSession(legacyCookie)) {
        isAdmin = true;
        authMethod = 'legacy';
    } else {
        // 2. Check Supabase Session + RBAC Role
        const sessionData = await getAdminProfile();
        
        if (sessionData && sessionData.user) {
            const profile = sessionData.profile;
            
            if (profile?.role === 'admin' || profile?.role === 'OPERATOR') {
                isAdmin = true;
                authMethod = 'supabase';
            }
        }
    }
    
    if (!isAdmin) {
        // Redirect before any HTML is sent to the client (fixes data leakage vulnerability)
        redirect('/login');
    }
    
    return <AdminLayoutClient skipGate={authMethod === 'supabase'}>{children}</AdminLayoutClient>;
}
