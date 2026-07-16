import { RhythmEngine } from "./src/lib/ai/intelligence-distiller";

async function generateMasterRhythmReport() {
    console.warn("==================================================");
    console.warn("🌍 NARPALA HUB: MASTER RHYTHM REPORT (MARCH 2026)");
    console.warn("==================================================\n");

    const activeBatches = [
        { id: "BATCH-NARP-01", farmer: "Ravi Kumar", species: "Sun-Dried Spinach", days: 45, total: 90, mockState: 'ACTIVE' },
        { id: "BATCH-NARP-02", farmer: "Anitha R.", species: "Heritage Carrots", days: 22, total: 60, mockState: 'ACTIVE' },
        { id: "BATCH-NARP-03", farmer: "Suresh P.", species: "Resilient Tomatoes", days: 85, total: 85, mockState: 'FINAL' },
        { id: "BATCH-NARP-04", farmer: "Lakshmi D.", species: "Crimson Chili", days: 10, total: 100, mockState: 'BROKEN' }
    ];

    for (const batch of activeBatches) {
        console.warn(`[Batch] ${batch.id} | Farmer: ${batch.farmer} | Crop: ${batch.species}`);

        if (batch.mockState === 'FINAL') {
            console.warn("   -> Triggering Final Certification Scan...");
            const run = await RhythmEngine.processRhythmCycle(batch.id, true);
            console.warn(`   🔸 Status: ${run.rhythm_status} | Cycle: Day ${batch.days}/${batch.total}`);
        } else if (batch.mockState === 'BROKEN') {
            console.warn(`   🔸 Status: BROKEN | Reason: 0 Grace Remaining. 48h Window Missed.`);
            console.warn(`   🔸 Permanent Downgrade: Heritage Daily Only.`);
        } else {
            console.warn(`   🔸 Status: ACTIVE | Cycle: Day ${batch.days}/${batch.total} (${Math.round(batch.days / batch.total * 100)}%)`);
            console.warn(`   🔸 Grace Vault: 3/3 Remaining`);
        }
        console.warn("--------------------------------------------------");
    }

    console.warn("\n📊 HUB SUMMARY:");
    console.warn("- Total Active Batches: 2");
    console.warn("- Supreme Certifications Awarded: 1");
    console.warn("- Broken Rhythms: 1");
    console.warn("\nJayeone Purity Standard: Enforced. 🛡️");
}

generateMasterRhythmReport().catch(console.error);
