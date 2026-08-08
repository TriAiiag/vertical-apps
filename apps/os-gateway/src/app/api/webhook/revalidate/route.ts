import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    const secret = process.env.SUPABASE_WEBHOOK_SECRET;

    if (!secret || authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();

    // Revalidate the entire public products route
    if (body.table === 'products') {
      revalidatePath('/api/public/products');
      return NextResponse.json({ revalidated: true, now: Date.now() });
    }

    return NextResponse.json({ revalidated: false, reason: 'unsupported_table' });
  } catch (err) {
      console.error("[route] Error:", err);
    return NextResponse.json({ error: 'Error processing webhook' }, { status: 500 });
  }
}
