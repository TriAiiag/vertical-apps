// ═══════════════════════════════════════════════════════════════
// INSTALL AT: src/app/api/cron/sunday-blast/route.ts
// PURPOSE: Every Sunday 8am — generate WhatsApp messages for all customers
// SCHEDULE: Add to vercel.json cron config (see bottom of this file)
// ═══════════════════════════════════════════════════════════════

import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { sendSundayBlast } from '@/lib/integrations/whatsapp';
import { requireCronSecret } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';

export async function GET(req: NextRequest) {
  try {
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    const supabase = getSupabaseServerAdmin();

    // Fetch all active customers
    const { data: customers, error } = await supabase
      .from('customers')
      .select('id, name, phone, city, area, usual_order, last_ordered_at')
      .eq('status', 'active')
      .order('city', { ascending: true });

    if (error) throw error;

    let automatedCount = 0;
    const messages = [];

    // Process and send messages
    for (const customer of (customers || [])) {
      const lastOrder = customer.usual_order?.length > 0
        ? customer.usual_order.map((item: any) => `${item.product} ${item.qty_kg}kg`).join(', ')
        : null;

      // Attempt automated send (if API keys configured)
      const sent = await sendSundayBlast(customer.phone, customer.name, lastOrder);
      if (sent) automatedCount++;

      messages.push({
        customer_id: customer.id,
        name: customer.name,
        phone: customer.phone,
        city: customer.city,
        sent_automated: sent,
        whatsapp_link: `https://wa.me/91${customer.phone}?text=${encodeURIComponent(lastOrder ? '...' : '...')}`, // Keep link as backup
      });
    }

    // Group by city for reporting
    const byCity = {
      AP: messages.filter(m => m.city === 'AP'),
      Hyderabad: messages.filter(m => m.city === 'Hyderabad'),
      Bangalore: messages.filter(m => m.city === 'Bangalore'),
    };

    return apiSuccess({
      total_customers: messages.length,
      automated_sent: automatedCount,
      by_city: {
        AP: byCity.AP.length,
        Hyderabad: byCity.Hyderabad.length,
        Bangalore: byCity.Bangalore.length,
      },
      generated_at: new Date().toISOString(),
    });

  } catch (error: any) {
    console.error('Sunday blast error:', error);
    return apiError(error.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// ADD THIS TO vercel.json in your project root:
// ═══════════════════════════════════════════════════════════════
//
// {
//   "crons": [
//     {
//       "path": "/api/cron/sunday-blast",
//       "schedule": "0 8 * * 0"
//     },
//     {
//       "path": "/api/cron/followup",
//       "schedule": "0 */6 * * *"
//     }
//   ]
// }
//
// ═══════════════════════════════════════════════════════════════
