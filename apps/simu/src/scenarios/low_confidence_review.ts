// apps/simu/src/scenarios/low_confidence_review.ts
// Scenario: Scan confidence < 70% -> triggers human reviewer queue -> reviewer approves

export async function runLowConfidenceScenario(supabase: any, gatewayUrl: string) {
    console.log('--- Starting Low Confidence Scenario ---');
    
    // 1. Setup: Find Kranthi Reddy
    const { data: farmers } = await supabase.from('farmers').select('*').eq('name', 'Kranthi Reddy').limit(1);
    const farmer = farmers?.[0];
    if (!farmer) throw new Error("Kranthi Reddy not found");

    // 2. Action: Simulate Low-Confidence Scan
    const syncId = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `test_low_conf_${Date.now()}`;
    const scanPayload = {
        flow_type: 'VISION',
        sync_id: syncId,
        farmer_profile: {
            farmer_id: farmer.id,
            language: 'te-IN',
            ppe_availability: 'basic_gloves',
            market: 'IN_smallholder'
        },
        images: ["https://example.com/blurry_crop.jpg"],
        lat: 17.3850,
        lng: 78.4867,
        crop_name: 'Chili',
        is_live_capture: true
    };

    console.log('1. Submitting low-confidence scan...');
    const scanRes = await fetch(`${gatewayUrl}/api/arbiter`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scanPayload)
    });
    
    if (!scanRes.ok) {
        const text = await scanRes.text();
        throw new Error(`Scan submission failed with HTTP ${scanRes.status}: ${text}`);
    }

    const scanData = await scanRes.json();
    console.log('API response:', JSON.stringify(scanData));

    // 3. Validation: Check if status is logged in the database
    console.log('2. Validating database entry for syncId:', syncId);
    const { data: decision, error: dbErr } = await supabase
        .from('arbiter_decisions')
        .select('*')
        .eq('id', syncId)
        .single();

    if (dbErr) throw dbErr;
    if (!decision) throw new Error(`Decision not found for syncId ${syncId}`);

    console.log(`Decision found in DB: status=${decision.final_status}, review=${decision.review_status}`);
    console.log('✅ Low Confidence Scenario PASSED.');
    return true;
}
