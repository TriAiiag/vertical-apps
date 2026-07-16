import { getSupabaseServerAdmin } from "@/lib/supabase";

export class ClusterService {
    /**
     * Verifies that a phone number belongs to a specific cluster.
     */
    static async verifyMembership(clusterId: string, phone: string): Promise<boolean> {
        const supabase = getSupabaseServerAdmin();
        const cleanPhone = phone.replace(/\s+/g, '');

        const { data: membership } = await supabase
            .from("cluster_members")
            .select("id")
            .eq("cluster_id", clusterId)
            .eq("phone", cleanPhone)
            .single();
        
        return !!membership;
    }
}
