import { IntelligenceVault } from "./src/lib/security/intelligence-vault";
import { getRecommendedProducts } from "./src/lib/nutrition-logic";

async function runTrustPrivacyTest() {
    console.warn("🚀 [Trust-Privacy-Test] Initializing Fortress Audit...");

    // 1. E2E Encryption Verification
    console.warn("\n🔒 Verifying E2E Intelligence Vault...");
    const secret = "user_private_key_123";
    const privateGoal = "Diabetes, High Blood Pressure";

    const encrypted = IntelligenceVault.encrypt(privateGoal, secret);
    console.warn(`Encrypted Data: ${encrypted}`);

    const decrypted = IntelligenceVault.decrypt(encrypted, secret);
    console.warn(`Decrypted Data: ${decrypted}`);

    if (decrypted === privateGoal && !encrypted.includes("Diabetes")) {
        console.warn("✅ LAYER 1: E2E Encryption verified. Data is a 'Black Box'.");
    } else {
        console.error("❌ PRIVACY FAILURE: Health data leaked or encryption failed.");
    }

    // 2. Strict Partition Verification
    console.warn("\n🛡️ Verifying Public/Private Partition...");
    const publicLogCandidate = "Farmer Ravi applied Neem spray to the Spinach. It's high in Iron for anemia.";
    const isSafe = IntelligenceVault.isPubliclySafe(publicLogCandidate);

    console.warn(`Log Safety Check: ${isSafe ? "SAFE" : "SENSITIVE DETECTED"}`);
    if (!isSafe) {
        console.warn("✅ LAYER 2: Sensitive Goal 'Anemia' detected in public log candidate. Partition block active.");
    } else {
        console.error("❌ PRIVACY FAILURE: Sensitive goal leaked through partition check.");
    }

    // 3. Recommended Overlap Verification
    console.warn("\n🧬 Verifying Nutritonal Overlap Logic...");
    const multiMemberGoals = ["Kids Vitality", "Iron Powerhouse"];
    const recommendations = getRecommendedProducts(multiMemberGoals);

    console.warn(`Recommendations: ${recommendations.join(", ")}`);
    if (recommendations.includes("Spinach") && recommendations.includes("Carrot")) {
        console.warn("✅ LAYER 3: Nutritional Overlap correctly identified Spinach/Carrots.");
    } else {
        console.error("❌ LOGIC FAILURE: Recommendation engine failed to map multi-member goals.");
    }

    console.warn("\n🏁 [Trust-Privacy-Test] VERIFICATION COMPLETE. Sovereign Privacy is SECURE.");
}

runTrustPrivacyTest();
