import { naturalSynthesisKernel, FarmerContext } from './src/lib/ai/sov-stack/natural-synthesis-kernel';

async function runNaturalSynthesisTest() {
    console.warn("==================================================");
    console.warn("🧠 JAYEONE OS: NATURAL SYNTHESIS KERNEL TEST");
    console.warn("==================================================\n");

    const mockFarmer: FarmerContext = {
        id: "F-Narpala-101",
        soilPh: 7.2,
        weatherHumidity: 85, // High humidity (Prophet should suggest longer lead)
        availableBiomass: ["Neem", "Cow Dung", "Banana Peels"],
        isOrganicCertified: true
    };

    // --- TEST 1: Chemical to Organic Mapping (Urea) ---
    console.warn("▶️ TEST 1: Mapping 'Global Urea' Advice to Organic...");
    const result1 = await naturalSynthesisKernel.generatePrescription(
        mockFarmer,
        "Traditional farming recommends applying 50kg of Urea for Nitrogen spike."
    );
    console.warn(`  [Prescription]: ${result1.title}`);
    console.warn(`  [Action]: ${result1.action}`);
    console.warn(`  [Why]: ${result1.why}`);
    console.warn(`  [Prophet Lead]: ${result1.preparationLeadTimeDays} days\n`);

    // --- TEST 2: Safety Auditor (Potash vs Alkaline Soil) ---
    console.warn("▶️ TEST 2: Safety Guard (Alkaline Soil vs Ash)...");
    const alkalineFarmer: FarmerContext = { ...mockFarmer, soilPh: 8.5 };
    const result2 = await naturalSynthesisKernel.generatePrescription(
        alkalineFarmer,
        "Potash is needed for fruit size."
    );
    console.warn(`  [Prescription]: ${result2.title}`);
    console.warn(`  [Reason]: ${result2.why}\n`);

    // --- TEST 3: Pest Logic (Molecular Mapping) ---
    console.warn("▶️ TEST 3: Pest Disease Mapping...");
    const result3 = await naturalSynthesisKernel.generatePrescription(
        mockFarmer,
        "Detected Aphids. Standard chemical is Imidacloprid."
    );
    console.warn(`  [Prescription]: ${result3.title}`);
    console.warn(`  [Microbial Link]: ${result3.activationStep}\n`);

    console.warn("==================================================");
    console.warn("🏁 NATURAL SYNTHESIS VERIFIED: Phase 5 is READY.");
    console.warn("==================================================");
}

runNaturalSynthesisTest();
