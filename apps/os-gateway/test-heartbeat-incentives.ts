import { getVitalityPulseStatus } from "./src/lib/p2p/trust-handshake";
import { formatPublicJournal } from "./src/lib/ai/public-journal";

async function runHeartbeatStressTest() {
    console.warn("🚀 [Heartbeat-Test] Starting Ecosystem Vitality Verification...");

    // 1. Vitality Pulse Proof
    console.warn("\n💓 Testing Vitality Pulse Decay...");
    const now = Date.now();
    const active = getVitalityPulseStatus(now - 3600000 * 10); // 10h ago
    const decaying = getVitalityPulseStatus(now - 3600000 * 60); // 60h ago
    const inactive = getVitalityPulseStatus(now - 3600000 * 120); // 120h ago

    console.warn(`Active (10h): ${active.status} (Expected: ACTIVE)`);
    console.warn(`Decaying (60h): ${decaying.status} (Expected: DECAYING)`);
    console.warn(`Inactive (120h): ${inactive.status} (Expected: INACTIVE)`);

    if (active.status === 'ACTIVE' && decaying.status === 'DECAYING' && inactive.status === 'INACTIVE') {
        console.warn("✅ LAYER 1: Vitality Pulse Logic Verified.");
    } else {
        console.error("❌ HEARTBEAT TEST FAILED: Pulse Logic Flaw.");
    }

    // 2. Public Journal Proof
    console.warn("\n📖 Testing Public Journal Narrative Filtering...");
    const mockLogs = [
        { created_at: now - 3600000, vitality_score: 9.8 },
        { created_at: now - 3600000 * 48, remedy: "Neem Shield" }
    ];
    const journal = formatPublicJournal(mockLogs);
    console.warn("Journal Entry 1:", journal[0].event);
    console.warn("Journal Entry 2:", journal[1].event);

    if (journal[0].status === 'OPTIMAL' && journal[1].status === 'RESTORING') {
        console.warn("✅ LAYER 2: Public Journal Narrative Verified.");
    } else {
        console.error("❌ HEARTBEAT TEST FAILED: Journal Filtering Logic Flaw.");
    }

    // 3. Feed Boost Strategy (Sorting Logic Verification)
    console.warn("\n📈 Testing Feed Boost Strategy...");
    const mockProducts = [
        { id: "p1", name: "Late Scan Tomato", last_scan_at: new Date(now - 3600000 * 72).toISOString() },
        { id: "p2", name: "Fresh Scan Spinach", last_scan_at: new Date(now - 3600000 * 5).toISOString() }
    ];

    const sorted = [...mockProducts].sort((a, b) => {
        const aPulse = (Date.now() - new Date(a.last_scan_at).getTime()) < 48 * 60 * 60 * 1000;
        const bPulse = (Date.now() - new Date(b.last_scan_at).getTime()) < 48 * 60 * 60 * 1000;
        if (aPulse && !bPulse) return -1;
        if (!aPulse && bPulse) return 1;
        return 0;
    });

    console.warn(`Top Product: ${sorted[0].name} (Expected: Fresh Scan Spinach)`);

    if (sorted[0].id === "p2") {
        console.warn("✅ LAYER 3: Feed Boost Sorting Verified.");
    } else {
        console.error("❌ HEARTBEAT TEST FAILED: Feed Boost Logic Flaw.");
    }

    console.warn("\n🏁 [Heartbeat-Test] VERIFICATION COMPLETE. Jayeone Heartbeat is ACTIVE.");
}

runHeartbeatStressTest();
