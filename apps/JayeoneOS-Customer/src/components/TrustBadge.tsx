import React from 'react';
import { ShieldCheck, ShieldAlert, Star, Sprout } from 'lucide-react';

/**
 * R346 Batch A (T4 trust pass, R345 A1) — TrustBadge. Revised in R346.1
 * (Chair 6819877569): status labels are now Telugu-first with English
 * secondary, per the repo non-negotiable.
 *
 * - Status strings describe the AI scan ('AI Scan: Clear' | 'AI Scan:
 *   Monitor' | 'AI Assessed' | 'Awaiting Scan') — never laboratory,
 *   chemical or food-safety certification ("Verified Clean" is retired).
 * - The numeric value is the arbiter classifier's CONFIDENCE: it renders
 *   only as an explicitly-labeled "AI confidence" percentage and is hidden
 *   entirely when null (no fabricated default).
 * - The badge carries an explicit non-lab disclaimer via its title
 *   attribute; the grid-level disclaimer lives in App.tsx.
 * - TELUGU WORDING IS AI-DRAFTED (R346.1 §5) and still requires owner /
 *   qualified-human Telugu review before release — no native-language
 *   adequacy is claimed.
 */

export type TrustStatus =
  | 'AI Scan: Clear'
  | 'AI Scan: Monitor'
  | 'AI Assessed'
  | 'Awaiting Scan';

/** R346.1: Telugu-first rendering with the precise English status as
 * secondary — the English string is also the API/status contract value,
 * so it stays visible rather than being translated away. */
const STATUS_LABELS: Record<TrustStatus, string> = {
  'AI Scan: Clear': 'AI స్కాన్: క్లియర్ · AI Scan: Clear',
  'AI Scan: Monitor': 'AI స్కాన్: నిఘా · AI Scan: Monitor',
  'AI Assessed': 'AI మూల్యాంకనం · AI Assessed',
  'Awaiting Scan': 'స్కాన్ రాలేదు · Awaiting Scan',
};

interface TrustBadgeProps {
    status: TrustStatus;
    score: number | null;
    rating?: number | null;
    reviewCount?: number;
}

export const TrustBadge: React.FC<TrustBadgeProps> = ({ status, score, rating, reviewCount }) => {
    const isScanned = status !== 'Awaiting Scan';

    return (
        <div className="flex flex-wrap items-center gap-1.5">
            <div
                title={`AI model confidence${score !== null ? ` ${score}%` : ''} — an AI assessment, not a laboratory test`}
                className={`px-2 py-1 rounded-lg border flex items-center gap-1.5 backdrop-blur-md ${
                isScanned
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600'
                : 'bg-amber-500/10 border-amber-500/20 text-amber-600'
            }`}>
                {isScanned ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
                <span className="text-[10px] font-black tracking-widest">
                    {STATUS_LABELS[status]}
                    {score !== null && ` · AI నమ్మకం ${score}% (AI confidence)`}
                </span>
            </div>
            {rating === null || rating === undefined || reviewCount === 0 ? (
                <div className="px-2 py-1 rounded-lg border bg-teal-500/10 border-teal-500/20 text-teal-700 flex items-center gap-1">
                    <Sprout size={12} className="text-teal-600" />
                    <span className="text-[10px] font-bold">కొత్త రైతు (New Farmer)</span>
                </div>
            ) : (
                <div className="px-2 py-1 rounded-lg border bg-amber-500/10 border-amber-500/20 text-amber-700 flex items-center gap-1">
                    <Star size={12} className="text-amber-500 fill-amber-500" />
                    <span className="text-[10px] font-bold">★ {Number(rating).toFixed(1)} {reviewCount ? `(${reviewCount})` : ''}</span>
                </div>
            )}
        </div>
    );
};
