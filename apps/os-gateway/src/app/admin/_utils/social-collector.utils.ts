// ── TYPES ──────────────────────────────────────────────────────────

export interface SocialSignal {
  source: "youtube" | "instagram" | "facebook" | "whatsapp_group" | "forum";
  url: string;
  title: string;
  language: string;
  views: number;
  likes: number;
  shares: number;
  comments: number;
  likeToViewRatio: number;          // 0-1, >0.1 is significant
  publishedAt: string;
  topComments: CommentSignal[];
  crossPlatformMatches: number;     // How many other sources describe same remedy
  creatorType: "farmer" | "researcher" | "general" | "unknown";
}

export interface CommentSignal {
  text: string;
  language: string;
  sentiment: "positive_outcome" | "negative_outcome" | "question" | "neutral";
  hasTriedIt: boolean;
  extractedOutcome?: string;         // "worked in 3 days", "didn't help"
  cropMentioned?: string;
  locationMentioned?: string;
  likes: number;
}

export interface PreVerifiedRemedy {
  topic: string;
  remedy_text: string;
  crop: string;
  language_origin: string;
  signals: SocialSignal[];
  social_trust_score: number;       // 0-100, based on signal analysis
  convergence_score: number;        // How many independent sources agree
  outcome_comment_count: number;    // Comments explicitly reporting outcomes
  positive_outcome_rate: number;    // % of outcome comments that are positive
  climate_mentions: string[];       // Climates/regions mentioned in comments
  recommended_for_pipeline: boolean;
  pipeline_entry_reason: string;
}

// ── QUERY BUILDER ──────────────────────────────────────────────────
// Builds smart search queries for different languages and crops

export function buildSearchQueries(crop: string, problem: string, language: string): string[] {
  const queries: string[] = [];

  const cropTranslations: Record<string, Record<string, string>> = {
    "Telugu": {
      "tomato": "టమాట", "gongura": "గోంగూర", "chilli": "మిరపకాయ",
      "spinach": "పాలకూర", "drumstick": "మునగ"
    },
    "Hindi": {
      "tomato": "टमाटर", "chilli": "मिर्च", "spinach": "पालक"
    },
    "Kannada": {
      "tomato": "ಟೊಮ್ಯಾಟೊ", "chilli": "ಮೆಣಸಿನಕಾಯಿ"
    },
    "Tamil": {
      "tomato": "தக்காளி", "chilli": "மிளகாய்"
    },
    "Swahili": {
      "tomato": "nyanya", "chilli": "pilipili"
    },
    "Indonesian": {
      "tomato": "tomat", "chilli": "cabai"
    }
  };

  const problemTranslations: Record<string, Record<string, string>> = {
    "Telugu": {
      "leaf curl": "ఆకు మడత", "stem borer": "కాండం తొలుచు పురుగు",
      "yellowing": "పసుపు రంగు", "fungus": "శిలీంధ్రం"
    },
    "Hindi": {
      "leaf curl": "पत्ती मोड़", "yellowing": "पीलापन", "fungus": "फफूंद"
    },
    "Swahili": {
      "leaf curl": "majani ya kujipinda", "fungus": "ukungu"
    }
  };

  const nativeCrop = cropTranslations[language]?.[crop.toLowerCase()] || crop;
  const nativeProblem = problemTranslations[language]?.[problem.toLowerCase()] || problem;

  // English queries (highest volume)
  queries.push(`natural farming ${crop} ${problem} organic remedy`);
  queries.push(`${crop} ${problem} jeevamrutha neem treatment`);
  queries.push(`zero budget natural farming ${crop} ${problem}`);

  // Native language queries
  if (nativeCrop !== crop || nativeProblem !== problem) {
    queries.push(`${nativeCrop} ${nativeProblem} సేంద్రియ`);
    queries.push(`natural farming ${nativeCrop} ${nativeProblem}`);
  }

  // Regional farming terms
  queries.push(`ZBNF ${crop} ${problem} Subhash Palekar`);
  queries.push(`organic ${crop} disease treatment India`);

  return queries;
}

// ── SOCIAL TRUST SCORE CALCULATOR ─────────────────────────────────

export function calculateSocialTrustScore(signals: SocialSignal[]): number {
  if (signals.length === 0) return 0;

  let score = 0;

  // 1. Cross-platform convergence (most valuable signal)
  // Same remedy in N independent sources = N × 8 points (up to 40)
  const convergencePoints = Math.min(40, signals.length * 8);
  score += convergencePoints;

  // 2. Outcome comment rate
  // Comments explicitly saying "tried it, worked" are gold
  const allComments = signals.flatMap(s => s.topComments);
  const triedComments = allComments.filter(c => c.hasTriedIt);
  const positiveTriedComments = triedComments.filter(c => c.sentiment === "positive_outcome");

  if (triedComments.length > 0) {
    const positiveRate = positiveTriedComments.length / triedComments.length;
    score += positiveRate * 30; // up to 30 points
  }

  // 3. Like-to-view ratio across sources
  const avgLikeRatio = signals.reduce((sum, s) => sum + s.likeToViewRatio, 0) / signals.length;
  score += Math.min(15, avgLikeRatio * 150); // up to 15 points

  // 4. Farmer-creator bonus
  const farmerSources = signals.filter(s => s.creatorType === "farmer").length;
  score += Math.min(15, farmerSources * 5); // up to 15 points

  return Math.min(100, Math.round(score));
}

// ── MOCK DATA for demonstration ─────────────────────────────────────
// In production, replace with real YouTube Data API calls

export const MOCK_SEARCH_RESULTS: Record<string, SocialSignal[]> = {
  "tomato leaf curl": [
    {
      source: "youtube",
      url: "https://youtube.com/watch?v=example1",
      title: "Tomato Leaf Curl Virus — Neem + Chilli Spray | Zero Budget Natural Farming",
      language: "Telugu",
      views: 847000,
      likes: 94000,
      shares: 12000,
      comments: 3200,
      likeToViewRatio: 0.111,
      publishedAt: "2023-08-14",
      creatorType: "farmer",
      crossPlatformMatches: 7,
      topComments: [
        { text: "నా టమాటా తోటలో ప్రయత్నించాను, 5 రోజుల్లో ఆకులు సరిగా అయ్యాయి", language: "Telugu", sentiment: "positive_outcome", hasTriedIt: true, extractedOutcome: "leaves recovered in 5 days", cropMentioned: "tomato", locationMentioned: "AP", likes: 847 },
        { text: "Tried on my farm in Kurnool, remarkable improvement in one week", language: "English", sentiment: "positive_outcome", hasTriedIt: true, extractedOutcome: "improvement in one week", cropMentioned: "tomato", locationMentioned: "Kurnool", likes: 312 },
        { text: "Didn't work for me, maybe I used wrong proportion", language: "English", sentiment: "negative_outcome", hasTriedIt: true, extractedOutcome: "did not work - proportion issue", likes: 45 },
        { text: "How many times to spray per week?", language: "English", sentiment: "question", hasTriedIt: false, likes: 89 },
      ]
    },
    {
      source: "youtube",
      url: "https://youtube.com/watch?v=example2",
      title: "Leaf Curl in Tomato - 100% Organic Solution | Subhash Palekar Method",
      language: "Hindi",
      views: 234000,
      likes: 31000,
      shares: 4500,
      comments: 890,
      likeToViewRatio: 0.132,
      publishedAt: "2023-11-02",
      creatorType: "farmer",
      crossPlatformMatches: 7,
      topComments: [
        { text: "Maine apne khet mein try kiya, bahut acha result mila", language: "Hindi", sentiment: "positive_outcome", hasTriedIt: true, extractedOutcome: "very good result", cropMentioned: "tomato", locationMentioned: undefined, likes: 234 },
        { text: "3 हफ्ते में पूरी फसल ठीक हो गई", language: "Hindi", sentiment: "positive_outcome", hasTriedIt: true, extractedOutcome: "entire crop recovered in 3 weeks", likes: 189 },
      ]
    },
    {
      source: "youtube",
      url: "https://youtube.com/watch?v=example3",
      title: "Tomato Viral Disease Treatment Without Chemicals — Karnataka Farmers",
      language: "Kannada",
      views: 156000,
      likes: 19000,
      shares: 2800,
      comments: 420,
      likeToViewRatio: 0.122,
      publishedAt: "2024-01-18",
      creatorType: "farmer",
      crossPlatformMatches: 7,
      topComments: [
        { text: "ಈ ವಿಧಾನ ಪ್ರಯತ್ನಿಸಿದೆ, ಒಳ್ಳೆ ಫಲಿತಾಂಶ ಸಿಕ್ಕಿತು", language: "Kannada", sentiment: "positive_outcome", hasTriedIt: true, extractedOutcome: "good result", cropMentioned: "tomato", locationMentioned: "Karnataka", likes: 312 },
      ]
    },
  ],
  "gongura aphid": [
    {
      source: "youtube",
      url: "https://youtube.com/watch?v=example4",
      title: "గోంగూర పురుగు నివారణ — నీమ్ కషాయం | Gongura Pest Control Naturally",
      language: "Telugu",
      views: 92000,
      likes: 14000,
      shares: 1800,
      comments: 340,
      likeToViewRatio: 0.152,
      publishedAt: "2024-02-20",
      creatorType: "farmer",
      crossPlatformMatches: 3,
      topComments: [
        { text: "అద్భుతమైన ఫలితం! మా గోంగూర తోటలో పని చేసింది", language: "Telugu", sentiment: "positive_outcome", hasTriedIt: true, extractedOutcome: "worked on gongura farm", cropMentioned: "gongura", locationMentioned: "AP", likes: 567 },
      ]
    }
  ]
};
