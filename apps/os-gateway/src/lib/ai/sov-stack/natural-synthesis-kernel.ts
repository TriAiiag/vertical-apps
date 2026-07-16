import fs from 'fs';
import path from 'path';
import { getSupabaseBrowserClient as getSupabase } from "../../../lib/supabase";

/**
 * PHASE 5.9.3: THE NATURAL SYNTHESIS KERNEL
 * 
 * Objective: Convert synthetic/chemical agricultural advice into sovereign
 * organic prescriptions using a 6-layer "Judge" architecture.
 * 
 * Concept: Reverse-engineering molecular functions (e.g., Urea -> Nitrogen)
 * and mapping them to biological twins (e.g., Gliricidia) while factoring
 * in microbial catalysts and predictive preparation.
 */

export interface FarmerContext {
    id: string;
    soilPh: number;
    weatherHumidity: number;
    availableBiomass: string[]; // e.g. ["Neem", "Gliricidia", "Banana Peels"]
    isOrganicCertified: boolean;
}

export interface Prescription {
    title: string;
    action: string;
    why: string; // Rule 05: Explain the "Why"
    activationStep: string; // Rule 04: Microbial Catalyst
    preparationLeadTimeDays: number; // Layer 0: Prophet
    confidenceScore: number;
}

const FORBIDDEN_MOLECULES = [
    'UREA', 'GLYPHOSATE', 'PARAQUAT', 'CHLORPYRIFOS', 'IMIDACLOPRID', 
    'CARBOFURAN', 'SUPERPHOSPHATE', 'POTASH', 'COPPER OXYCHLORIDE'
];

export class NaturalSynthesisKernel {

    private async findSovereignAlternative(query: string, context: FarmerContext): Promise<any> {
        try {
            const supabase = getSupabase();
            const semanticQuery = `${query} for ${context.availableBiomass.join(", ")}`;
            
            // Try to use the search_intel function (pgvector)
            const { data, error } = await supabase.rpc('search_intel', {
                query_text: semanticQuery,
                match_count: 3
            } as any);

            if (!error && (data as any)?.length > 0) {
                // Take the most relevant match
                const bestMatch = (data as any)[0];
                return {
                    source: bestMatch.metadata.ingredients?.[0] || 'Natural Remedy',
                    bioAvailRate: bestMatch.metadata.score / 100 || 0.8,
                    reason: bestMatch.content,
                    confidence: bestMatch.metadata.score / 100
                };
            }
        } catch (e) {
            console.error("[Natural-Synthesis] Semantic search failed, using legacy vault", e);
        }
        return null;
    }

    private async getBioMapping(): Promise<Record<string, { source: string, bioAvailRate: number, reason: string }>> {
        const mapping: Record<string, { source: string, bioAvailRate: number, reason: string }> = {};

        // 1. Try Supabase Knowledge Vault First
        try {
            const supabase = getSupabase();
            const { data, error } = await supabase
                .from('knowledge_vault')
                .select('*')
                .eq('status', 'verified');
            
            if (!error && data && data.length > 0) {
                data.forEach((entry: any) => {
                    if (entry.topic) {
                        const targetChem = entry.topic.toUpperCase();
                        // Parse localized_text: Substitute [chem] with: [Source]. [Reason]. (BioAvail: [rate])
                        const text = entry.raw_text || '';
                        const bioAvailMatch = text.match(/\(BioAvail:\s*([\d.]+)\)/i);
                        const bioAvailRate = bioAvailMatch ? parseFloat(bioAvailMatch[1]) : 0.5;

                        const substituteMatch = text.match(/with:\s*(.*?)\.\s*(.*)\s*\(BioAvail/i);
                        const source = substituteMatch ? substituteMatch[1] : 'Organic Remedy';
                        const reason = substituteMatch ? substituteMatch[2] : text;

                        mapping[targetChem] = { source, bioAvailRate, reason };
                    }
                });
                console.warn("[Natural-Synthesis] Loaded", Object.keys(mapping).length, "remedies from Supabase Vault.");
                return mapping;
            }
        } catch (e) {
            console.error("[Natural-Synthesis] Failed to load from Supabase, attempting local file vault fallback", e);
        }

        // 2. Try Local File Vault Fallback
        try {
            
            const possiblePaths = [
                path.join(process.cwd(), 'geo_aware_knowledge_vault.json'),
                path.join(process.cwd(), '../../geo_aware_knowledge_vault.json')
            ];
            
            let vaultPath = '';
            for (const p of possiblePaths) {
                if (fs.existsSync(p)) {
                    vaultPath = p;
                    break;
                }
            }

            if (!vaultPath) throw new Error("Vault not found");

            const vaultData = JSON.parse(fs.readFileSync(vaultPath, 'utf-8'));

            vaultData.forEach((entry: any) => {
                if (entry.chemical_target) {
                    const text = entry.localized_text;
                    const bioAvailMatch = text.match(/\(BioAvail:\s*([\d.]+)\)/i);
                    const bioAvailRate = bioAvailMatch ? parseFloat(bioAvailMatch[1]) : 0.5;

                    const substituteMatch = text.match(/with:\s*(.*?)\.\s*(.*)\s*\(BioAvail/i);
                    const source = substituteMatch ? substituteMatch[1] : 'Organic Remedy';
                    const reason = substituteMatch ? substituteMatch[2] : entry.localized_text;

                    mapping[entry.chemical_target.toUpperCase()] = { source, bioAvailRate, reason };
                }
            });
            console.warn("[Natural-Synthesis] Loaded", Object.keys(mapping).length, "remedies from File Vault.");
            return mapping;
        } catch (error) {
            console.error("[Natural-Synthesis] Failed to load geo-aware file vault, falling back to static mapping", error);
            // 3. Fallback to static mapping
            return {
                'UREA': { source: 'Gliricidia Sepium / Green Manure', bioAvailRate: 0.05, reason: 'N-fixing legumes provide slow-release Nitrogen without nitrogen-burn risk.' },
                'SUPERPHOSPHATE': { source: 'Bone Meal + Vinegar Ferment', bioAvailRate: 0.12, reason: 'Vinegar makes phosphorus soluble; Bone meal provides calcium-phosphate structure.' },
                'POTASH': { source: 'Banana Peel Ash / Wood Ash', bioAvailRate: 0.08, reason: 'Ash provides high-concentration Potassium (K) required for fruit expansion.' },
                'IMIDACLOPRID': { source: 'Dashaparani Ark (10-Leaf Extract)', bioAvailRate: 0.9, reason: 'Multiplex of alkaloids disrupts pest nervous system without killing pollinators.' }
            };
        }
    }

    /**
     * 🛡️ WAVE 4: SYNTHETIC TOXICITY SHIELD
     * Blocks and reverse-engineers synthetic molecular advice.
     */
    private checkToxicityShield(target: string): { isToxic: boolean; molecularTwin?: string } {
        const isToxic = FORBIDDEN_MOLECULES.includes(target.toUpperCase());
        return { 
            isToxic, 
            molecularTwin: isToxic ? target.toUpperCase() : undefined 
        };
    }

    /**
     * EXECUTE SYNTHESIS
     * The 6-Layer reasoning loop.
     */
    public async generatePrescription(context: FarmerContext, chemicalAdvice: string, detectedDisease?: string): Promise<Prescription> {
        console.warn(`[Natural-Synthesis] 🧪 Synthesizing sovereign remedy for: "${chemicalAdvice}" (${detectedDisease || 'Unknown Disease'})`);

        // Get dynamic molecular mapping from Vault
        const mappingRegistry = await this.getBioMapping();

        // LAYER 0: THE PROPHET (Predictive Prep)
        // If humidity is high or rain is coming, we need to ferment earlier.
        const leadTime = context.weatherHumidity > 70 ? 14 : 7;

        // LAYER 1: THE SPECIALIST (Molecular Mapping)
        const targetChemical = this.extractChemicalTarget(chemicalAdvice, mappingRegistry);
        
        // 🛡️ WAVE 4: TOXICITY INTERCEPTION
        const shield = this.checkToxicityShield(targetChemical);
        if (shield.isToxic) {
            console.warn(`[Natural-Synthesis] 🛡️ Synthetic Molecule Detected: ${shield.molecularTwin}. Intercepting for Sovereign Conversion.`);
        }

        // 🛡️ WAVE 3: Try Semantic Search with Disease Grounding First
        const searchQuery = detectedDisease 
            ? `Organic alternative for ${targetChemical} to treat ${detectedDisease}`
            : `Organic alternative for ${targetChemical}`;
            
        let mapping = await this.findSovereignAlternative(searchQuery, context);
        let isGrounded = !!mapping;

        // Fallback to Registry
        if (!mapping) {
            mapping = mappingRegistry[targetChemical];
        }

        if (!mapping) {
            return this.generateSafetyAlternative(`Sovereign Mapping for '${targetChemical}' unknown. Defaulting to standard compost loop.`);
        }

        // LAYER 2: THE AUDITOR (Safety Guard)
        // e.g., Don't suggest Wood Ash if soil pH is already > 8.0 (Alkaline).
        if (targetChemical === 'POTASH' && context.soilPh > 8.0) {
            return this.generateSafetyAlternative("Soil is already alkaline. Use fermented fruit peel instead of ash to avoid pH spike.");
        }

        // LAYER 3: THE ARCHITECT (Bio-Concentration)
        // Chemical parity: Urea is 46% N. Gliricidia is ~3% N. 
        // We calculate the volume needed to match the chemical's impact.
        const requiredBiomassKg = (1 / mapping.bioAvailRate).toFixed(1);

        // LAYER 4: THE CHIEF (Rule 04 & UX)
        // 🛡️ WAVE 3: Confidence Gate. If not grounded in RAG, lower the score.
        const baseConfidence = isGrounded ? 0.94 : 0.50;
        const disclaimer = isGrounded 
            ? "" 
            : " (Note: This is a general chemical substitution, not specifically verified for this disease.)";

        const result: Prescription = {
            title: `Organic ${targetChemical} Alternative: ${mapping.source}`,
            action: `Apply ${requiredBiomassKg}kg of ${mapping.source} per hectare.`,
            why: mapping.reason + disclaimer + " " + `Rule 05: This mapping preserves soil microbial life compared to ${targetChemical}.`,
            activationStep: "Rule 04: Mix with 1 Litre of Jivamrut (Active Bacteria) to unlock nutrient availability.",
            preparationLeadTimeDays: leadTime,
            confidenceScore: baseConfidence
        };

        // 🛡️ WAVE 4: ENFORCE ORGANIC PURITY
        if (shield.isToxic) {
            result.why = `[SOVEREIGN CONVERSION] ${result.why} \n\nRule 0: This substitution was MANDATORY because ${shield.molecularTwin} is a synthetic compound that destroys soil microbial life. We have reverse-engineered its molecular function into this organic equivalent.`;
        }

        // LAYER 5: THE SCHOLAR (Feedback Loop Initialization)
        this.scheduleFeedback(context.id, result.title);

        console.warn(`[Natural-Synthesis] ✅ Wisdom Generated. "Prophet" suggests ${leadTime}-day lead. Confidence: ${baseConfidence}`);
        return result;
    }

    private extractChemicalTarget(advice: string, mappingRegistry: Record<string, any>): string {
        const uppercaseAdvice = advice.toUpperCase();
        const chemicals = Object.keys(mappingRegistry);
        
        for (const chem of chemicals) {
            if (uppercaseAdvice.includes(chem)) return chem;
        }

        // Broad conversational fallbacks for older legacy terms
        if (uppercaseAdvice.includes('PESTICIDE') || uppercaseAdvice.includes('BUG') || uppercaseAdvice.includes('APHID')) return 'IMIDACLOPRID';
        if (uppercaseAdvice.includes('NEMATODE')) return 'CARBOFURAN';
        if (uppercaseAdvice.includes('TERMITE')) return 'CHLORPYRIFOS';
        if (uppercaseAdvice.includes('FUNGICIDE') || uppercaseAdvice.includes('BLIGHT')) return 'COPPER OXYCHLORIDE';
        if (uppercaseAdvice.includes('WEED')) return 'GLYPHOSATE';

        return 'UNKNOWN';
    }

    private generateSafetyAlternative(reason: string): Prescription {
        return {
            title: "Safety Intervention",
            action: "Halt original prescription.",
            why: reason,
            activationStep: "Standard Mulching only.",
            preparationLeadTimeDays: 0,
            confidenceScore: 1.0
        };
    }

    private scheduleFeedback(farmerId: string, prescriptionName: string) {
        console.warn(`[Scholar] 🎓 Scheduled Post-Harvest Audit for Farmer ${farmerId} regarding: ${prescriptionName}`);
        // In local mock, we log this for the database.
    }
}

export const naturalSynthesisKernel = new NaturalSynthesisKernel();
