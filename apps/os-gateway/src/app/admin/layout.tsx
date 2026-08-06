import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSupabaseServerClient, verifyAdminSession } from '@/lib/security/route-guards';
import AdminLayoutClient from './admin-layout-client';

const ADMIN_SESSION_COOKIE = "jayeone_admin_session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    let isAdmin = false;
    
    // 1. Check Legacy Signed Cookie
    const cookieStore = await cookies();
    const legacyCookie = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    if (await verifyAdminSession(legacyCookie)) {
        isAdmin = true;
    } else {
        // 2. Check Supabase Session + RBAC Role
        const supabase = await getSupabaseServerClient();
        const { data: { user } } = await supabase.auth.getUser();
        
        if (user) {
            const { data: profile } = await supabase
                .from('profiles')
                .select('role')
                .eq('id', user.id)
                .single();
            
            if (profile?.role === 'admin' || profile?.role === 'OPERATOR') {
                isAdmin = true;
            }
        }
    }
    
    if (!isAdmin) {
        // Redirect before any HTML is sent to the client (fixes data leakage vulnerability)
        redirect('/login');
    }
    
    return <AdminLayoutClient>{children}</AdminLayoutClient>;
}
