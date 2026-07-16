import { NextRequest, NextResponse } from "next/server";
import { sendWhatsAppMessage } from "@/lib/integrations/whatsapp";
import { requireAdminSession } from "@/lib/security/route-guards";

export async function POST(req: NextRequest) {
    const authResult = await requireAdminSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    try {
        const { clusterId, neighbors } = await req.json();
        
        let sentCount = 0;
        for (const n of neighbors) {
            if (!n.phone) continue;
            
            const success = await sendWhatsAppMessage({
                to: n.phone,
                text: `🌿 Jayeone Farms Update\n\nNamaskar ${n.name} garu,\nYour batch order from ${clusterId} has been packed and dispatched! Expected delivery is today.`
            });
            if (success) sentCount++;
        }
        
        return NextResponse.json({ success: true, sentCount });
    } catch (err: any) {
        console.error("Dispatch Error:", err);
        return NextResponse.json({ error: "Internal Error" }, { status: 500 });
    }
}
