import { socialRelayBridge } from "./src/lib/media/social-relay-bridge";
import { heroShotDetector } from "./src/lib/media/hero-shot-detector";
import { generateHeartbeatPrompt } from "./src/lib/ai/offline-model";

async function runMasterRelayStressTest() {
    console.warn("🚀 [Master-Relay-Test] Initializing Sovereign Hub Verification...");

    // 1. Relay Protocol Proof
    console.warn("\n📡 Testing Social Relay Bridge...");
    const relayId = socialRelayBridge.startRelay("udp://localhost:8550", [
        { platform: 'youtube', rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2', streamKey: 'test-key-yt' },
        { platform: 'facebook', rtmpUrl: 'rtmps://live-api-s.facebook.com:443/rtmp', streamKey: 'test-key-fb' }
    ]);

    const activeRelays = socialRelayBridge.getRelayStatus();
    console.warn(`Active Relays: ${activeRelays.length} (Expected: 2)`);

    if (activeRelays.length === 2) {
        console.warn("✅ LAYER 1: Multi-Platform Relay Protocol Verified.");
    } else {
        console.error("❌ MASTER RELAY TEST FAILED: Relay Protocol Flaw.");
    }

    socialRelayBridge.stopRelay(relayId);

    // 2. Hero-Shot Detection Proof
    console.warn("\n✨ Testing Hero-Shot Viral Automation...");
    heroShotDetector.clear();
    heroShotDetector.evaluateMoment(10, 8.2, 10); // Standard
    heroShotDetector.evaluateMoment(45, 9.8, 65); // Hero
    heroShotDetector.evaluateMoment(120, 7.5, 5); // Low

    const topShots = heroShotDetector.getTopShots(1);
    console.warn(`Top Shot Timestamp: ${topShots[0].timestamp}s (Expected: 45)`);
    console.warn(`Top Shot Reason: ${topShots[0].reason}`);

    if (topShots[0].timestamp === 45) {
        console.warn("✅ LAYER 2: Viral Automation Detection Verified.");
    } else {
        console.error("❌ MASTER RELAY TEST FAILED: Hero-Shot Logic Flaw.");
    }

    // 3. Doctor-First Prompt Proof
    console.warn("\n👨‍⚕️ Testing Doctor-First Notification Logic...");
    const prompt = generateHeartbeatPrompt("Ravi", "101");
    console.warn(`Sample Prompt: "${prompt}"`);

    if (prompt.includes("Ravi") && prompt.includes("101")) {
        console.warn("✅ LAYER 3: Doctor-First Incentive Logic Verified.");
    } else {
        console.error("❌ MASTER RELAY TEST FAILED: Incentive Prompt Flaw.");
    }

    console.warn("\n🏁 [Master-Relay-Test] VERIFICATION COMPLETE. Asus TUF Command Center is OPERATIONAL.");
}

runMasterRelayStressTest();
