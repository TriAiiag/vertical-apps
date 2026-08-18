import { NextRequest, NextResponse } from 'next/server';
import { routeToModel } from '@/lib/ai/model-router';
import { genAI, callGroqWhisper } from '@/lib/ai/ai-clients';
import { apiError } from '@/lib/api-utils';
import { requireFarmerSession } from "@/lib/security/route-guards";

/**
 * JAYEONE OS — UNIFIED TRANSCRIPTION
 * Tier 1: Groq Whisper-v3 (Sub-500ms, Very high accuracy for rural dialects)
 * Tier 2: Gemini Flash (Fallback, Multimodal)
 * Tier 3: Text Fallback (Friendly retry)
 */

export async function POST(req: NextRequest) {
    const authResult = await requireFarmerSession(req as unknown as NextRequest);
    if (authResult) return authResult;

    const { getClientIP } = await import('@/lib/security/ip-utils');
    const ip = getClientIP(req);
    const { checkRateLimit } = await import('@/lib/security/rate-limit');
    const isLimited = await checkRateLimit(ip, 'ai_routes_ip', 10, 60 * 1000);
    if (isLimited) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
    }

  try {
    let audioBlob: Blob | null = null;
    let language = 'en';

    // Handle both Multipart (Binary) and JSON (Base64)
    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const audioFile = formData.get('file') as File;
      language = (formData.get('language') as string) || 'en';
      audioBlob = audioFile;
    } else {
      const { audioData, language: lang, mimeType } = await req.json();
      language = lang || 'en';
      const binary = Buffer.from(audioData, 'base64');
      audioBlob = new Blob([binary], { type: mimeType || 'audio/mp3' });
    }

    if (!audioBlob) throw new Error("No audio provided");

    // ─── TIER 1: GROQ WHISPER-V3 ──────────────────────────────────────────
    const whisperRes = await callGroqWhisper(audioBlob, language);
    if (whisperRes.success) {
      return NextResponse.json({ success: true, text: whisperRes.text, model_used: 'groq-whisper-v3', tier: 1 });
    } else {
      console.warn(`[Transcribe] Groq Tier 1 failed: ${whisperRes.error}`);
    }

    // ─── TIER 2: GEMINI FLASH ─────────────────────────────────────────────
    try {
      // Need base64 for Gemini
      const buffer = Buffer.from(await audioBlob.arrayBuffer());
      const base64 = buffer.toString('base64');
      
      const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
      const prompt = `Transcribe this farmer audio accurately. Language: ${language}. Output TEXT ONLY.`;

      const result = await model.generateContent([
        { inlineData: { mimeType: audioBlob.type || 'audio/mp3', data: base64 } },
        { text: prompt }
      ]);
      const text = result.response.text().trim();
      return NextResponse.json({ success: true, text, model_used: 'gemini-1.5-flash', tier: 2 });
    } catch (geminiErr: any) {
      console.warn(`[Transcribe] Gemini Tier 2 failed: ${geminiErr.message}`);
    }

    // ─── TIER 3: FRIENDLY FALLBACK ────────────────────────────────────────
    const fallback = await routeToModel({
      systemPrompt: `Transcribe failed. Ask the farmer in ${language} to type their question.`,
      userMessage: 'Transcription tool offline.',
    });

    return NextResponse.json({
      success: false,
      text: fallback.text,
      model_used: fallback.model_used,
      tier: 4,
    });

  } catch (error: any) {
    console.error('[Transcribe] Fatal error:', error);
    return apiError(error.message);
  }
}
