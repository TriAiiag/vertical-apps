import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';

/**
 * 🎙️ PHASE 14: WHISPER 3-SECOND LANGUAGE DETECTION
 *
 * C4 FIX (revised): Instead of requireFarmerSession (which breaks callers
 * that don't send Bearer tokens), use IP-based rate limiting (10 req/min).
 * This prevents credit burn while keeping the feature working.
 * TODO: Add proper farmer session auth when the farmer app is rewired.
 *
 * Receives a small 3-second audio chunk from the farmer, sends it to
 * Groq Whisper-large-v3, and returns the detected language ISO code
 * together with a REAL mathematical confidence score derived from
 * segment-level log-probabilities.
 *
 * WHY REAL CONFIDENCE MATTERS (Bayer Agritech Safety Standard):
 * A fake confidence of 0.98 means the UI auto-switches language even
 * during tractor noise, wind, or code-switching. That can cause the
 * Bayer Rule Engine's safety override messages to be shown in the wrong
 * language — a compliance and crop-safety failure.
 *
 * HOW CONFIDENCE IS CALCULATED:
 * Groq verbose_json returns segments[], each with an avg_logprob field.
 * avg_logprob is a negative log-likelihood (e.g., -0.3 = high confidence).
 * We convert: realConfidence = exp(mean(avg_logprob)) → range 0.0–1.0
 * Threshold: confidence < 0.5 → treat as "uncertain, do not auto-switch".
 */

// Minimum real confidence required to trust a language switch.
// Below this threshold, the farm companion will NOT auto-switch.
const MIN_CONFIDENCE_THRESHOLD = 0.5;

export async function POST(req: NextRequest) {
  // 🔒 C4 FIX (revised): Rate limit instead of auth (callers don't send Bearer yet)
  const ip = getClientIP(req);
  const isLimited = await checkRateLimit(ip, 'whisper-detect', 10, 60 * 1000); // 10 req/min
  if (isLimited) {
    return NextResponse.json({ error: 'Rate limit exceeded. Try again later.' }, { status: 429 });
  }

  try {
    const formData = await req.formData();
    const audioFile = formData.get('file') as Blob;

    if (!audioFile) {
      return NextResponse.json({ error: 'No audio data received.' }, { status: 400 });
    }

    const groqApiKey = process.env.GROQ_API_KEY;
    if (!groqApiKey) {
      return NextResponse.json({ error: 'Groq API key not configured.' }, { status: 500 });
    }

    // --- Build Groq request ---
    const groqFormData = new FormData();
    groqFormData.append('file', audioFile, 'detect.webm');
    groqFormData.append('model', 'whisper-large-v3');
    groqFormData.append('response_format', 'verbose_json');

    const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${groqApiKey}` },
      body: groqFormData,
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error?.message || 'Groq Whisper API failed.');
    }

    // --- REAL CONFIDENCE CALCULATION ---
    // verbose_json returns: { language, text, segments: [{ avg_logprob, ... }] }
    // avg_logprob is a negative number; closer to 0 = more confident.
    // We convert to a 0-1 probability via exp(mean(avg_logprob)).
    const segments: { avg_logprob: number }[] = data.segments || [];

    let realConfidence = 0;
    if (segments.length > 0) {
      const meanLogProb =
        segments.reduce((sum, seg) => sum + seg.avg_logprob, 0) / segments.length;
      realConfidence = Math.exp(meanLogProb); // e.g., exp(-0.1) ≈ 0.90, exp(-1.5) ≈ 0.22
    }

    // Detected language ISO 639-1 code (e.g., "te", "hi", "kn", "ta")
    const detectedLanguage: string = data.language || 'te';

    // Flag whether confidence is high enough to act on
    const isReliable = realConfidence >= MIN_CONFIDENCE_THRESHOLD;

    console.warn(
      `[Whisper] Detected: ${detectedLanguage} | Confidence: ${realConfidence.toFixed(3)} | Reliable: ${isReliable}`
    );

    return NextResponse.json({
      success: true,
      language: detectedLanguage,            // ISO 639-1 (matches farm-companion caller)
      detectedLanguage,                      // also kept for backward compat
      confidence: realConfidence,            // REAL value, 0.0–1.0
      isReliable,                            // true only if confidence >= 0.5
      transcription: data.text || '',
      segments: segments.length,             // useful for debugging in admin
      message: isReliable
        ? 'Language detected with high confidence.'
        : 'Audio detected but confidence is low — language switch suppressed.',
    });

  } catch (error: any) {
    console.error('[Whisper] Detection Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

