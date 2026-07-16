/**
 * JAYEONE OS: Global Region & Language Routing Utility
 * Maps GPS coordinates to regional agricultural context and languages.
 */

export interface RegionalContext {
    country: string;
    region: string;
    primaryLanguage: string;
    languageCode: string; // BCP-47
    isIndic: boolean;
}

/**
 * Derives regional context from GPS coordinates.
 * In a full production system, this would use a reverse-geocoding API or 
 * a local GeoJSON boundary set.
 */
export function getRegionalContext(lat: number, lng: number): RegionalContext {
    // 🇮🇳 INDIA BOUNDARIES (Rough bounding box for primary Ag-zones)
    const isIndia = lat > 6.0 && lat < 36.0 && lng > 68.0 && lng < 98.0;

    if (isIndia) {
        // Simple heuristic for Indian states based on coordinates
        // Andhra Pradesh / Telangana area
        if (lat > 12.0 && lat < 19.0 && lng > 77.0 && lng < 84.0) {
            return {
                country: 'India',
                region: 'Andhra Pradesh / Telangana',
                primaryLanguage: 'Telugu',
                languageCode: 'te-IN',
                isIndic: true
            };
        }
        
        // Northern / Hindi belt
        if (lat > 20.0) {
            return {
                country: 'India',
                region: 'North India',
                primaryLanguage: 'Hindi',
                languageCode: 'hi-IN',
                isIndic: true
            };
        }

        // Default India fallback
        return {
            country: 'India',
            region: 'South India',
            primaryLanguage: 'Kannada/Tamil/Telugu',
            languageCode: 'en-IN',
            isIndic: true
        };
    }

    // 🌍 GLOBAL FALLBACK (English as lingua franca for Ag-Science)
    return {
        country: 'Global',
        region: 'International',
        primaryLanguage: 'English',
        languageCode: 'en-US',
        isIndic: false
    };
}

/**
 * Returns the best translation provider for the region.
 */
export function getTranslationProvider(context: RegionalContext): 'Bhashini' | 'IndicTrans2' | 'SeamlessM4T' | 'Qwen' {
    if (context.isIndic) {
        return 'IndicTrans2'; // Preferred for Indian rural dialects
    }
    return 'SeamlessM4T'; // Meta's model for global coverage
}
