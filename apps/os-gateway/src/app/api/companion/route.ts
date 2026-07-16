import { NextRequest, NextResponse } from 'next/server';
import { routeToModel } from '@/lib/ai/model-router';
import { requireFarmerSession } from "@/lib/security/route-guards";

export async function POST(req: NextRequest) {
    const authResult = await requireFarmerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

  try {
    const { systemPrompt, messages } = await req.json();

    // Build a single userMessage string from conversation history
    const history = messages
      .map((m: any) => `${m.role === 'user' ? 'Farmer' : 'Jayeone'}: ${m.content}`)
      .join('\n');

    const result = await routeToModel({
      systemPrompt: systemPrompt || 'You are Jayeone, a natural farming AI companion for farmers.',
      userMessage: history,
    });

    return NextResponse.json({
      success: true,
      text: result.text,
      model_used: result.model_used,
      tier: result.tier,
      fallback_reason: result.fallback_reason,
    });

  } catch (error: any) {
    console.error('Companion API error:', error);
    return NextResponse.json({
      success: false,
      error: error.message,
    }, { status: 500 });
  }
}
