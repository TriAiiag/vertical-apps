/**
 * Filters and transforms technical AI language into farmer-friendly "voice"
 * centered around the Jayeone philosophy of soil health and vitality.
 */
export function toDisplayVoice(text: string): string {
    if (!text) return "";
    return text
        .replace(/\bpathogen\b|\bfungus\b|\binfection\b/gi, "drop in stamina")
        .replace(/\bpests\b|\binfestation\b/gi, "visiting travelers")
        .replace(/\bsymptoms\b|\bdisease\b/gi, "weakened foundation")
        .replace(/\beradicate\b|\bkill\b|\bspray\b/gi, "boosting stamina and essence")
        .replace(/\btreatment\b/gi, "foundation restoration");
}
