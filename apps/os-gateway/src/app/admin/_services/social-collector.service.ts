import type { CommentSignal } from "../_utils/social-collector.utils";

// ── COMMENT ANALYZER — runs via Claude API ─────────────────────────
export async function analyzeComments(
  comments: string[],
  crop: string,
  remedy: string
): Promise<{ signals: CommentSignal[]; summary: string }> {

  const res = await fetch("/api/ai/anthropic-proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: `You analyze comments on farming remedy videos to extract social proof signals.

For each comment, detect:
1. Did this person TRY the remedy? (look for past tense descriptions)
2. What was their outcome? ("worked", "didn't work", "improving", "no change")
3. What crop and location context do they mention?
4. What language is the comment in?

You understand farming comments in ALL languages — Telugu, Hindi, Tamil, Kannada, Swahili, Indonesian, Spanish, etc.

Comments like:
- "tried this on my tomatoes, leaves recovered in 4 days" → tried=true, outcome=positive
- "నా పొలంలో పని చేసింది" → tried=true, outcome=positive (Telugu: "worked on my farm")
- "will try this tomorrow" → tried=false
- "nice video" → tried=false, neutral

Return ONLY JSON:
{
  "signals": [
    {
      "text": "first 60 chars of comment",
      "language": "Telugu|Hindi|English|etc",
      "sentiment": "positive_outcome|negative_outcome|question|neutral",
      "hasTriedIt": true/false,
      "extractedOutcome": "worked in 3 days" or null,
      "cropMentioned": "tomato" or null,
      "locationMentioned": "AP|Maharashtra|Kenya" or null,
      "likes": 0
    }
  ],
  "summary": "X out of Y commenters tried it. Z% reported positive outcomes."
}`,
      messages: [{
        role: "user",
        content: `Crop: ${crop}\nRemedy being discussed: ${remedy}\n\nComments to analyze:\n${comments.map((c, i) => `${i + 1}. ${c}`).join("\n")}`
      }]
    })
  });

  try {
    const data = await res.json();
    const text = data.content?.[0]?.text || "{}";
    const parsed = JSON.parse(text.replace(/```json|```/g, "").trim());
    return parsed;
  } catch {
    return { signals: [], summary: "Analysis failed" };
  }
}

// ── CROSS-SOURCE CONVERGENCE DETECTOR ─────────────────────────────
// Asks Claude: are these different sources describing the same remedy?
export async function detectConvergence(
  sources: Array<{ title: string; snippet: string }>
): Promise<{
  convergedRemedy: string;
  convergenceScore: number;
  keyIngredients: string[];
  applicationMethod: string;
}> {

  const res = await fetch("/api/ai/anthropic-proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: `You analyze multiple farming remedy sources to detect convergence.

Convergence means: multiple independent people discovered the same remedy.
This is strong evidence it works — they didn't copy each other.

High convergence: 8 sources all mention neem + garlic spray for aphids → same core remedy
Low convergence: 8 sources each mention completely different ingredients

Return ONLY JSON:
{
  "convergedRemedy": "The unified remedy description synthesized from all sources",
  "convergenceScore": 0-100,
  "keyIngredients": ["neem oil", "garlic", "water"],
  "applicationMethod": "spray at dusk, dilute 1:10",
  "conflicts": "any contradictions between sources (timing, quantity, method)"
}`,
      messages: [{
        role: "user",
        content: `Analyze these ${sources.length} sources for remedy convergence:\n\n${sources.map((s, i) => `Source ${i + 1}: ${s.title}\n${s.snippet}`).join("\n\n")}`
      }]
    })
  });

  try {
    const data = await res.json();
    const text = data.content?.[0]?.text || "{}";
    return JSON.parse(text.replace(/```json|```/g, "").trim());
  } catch {
    return { convergedRemedy: "", convergenceScore: 0, keyIngredients: [], applicationMethod: "" };
  }
}
