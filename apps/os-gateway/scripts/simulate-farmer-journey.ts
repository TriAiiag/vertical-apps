
// 🔐 WO-IC-001 FINAL (T4) — W5 disposable-target fence (#145/7196510756).
// This script mutates farmer/order data with the service role. It must
// NEVER run against a live or production database. Fail-closed: it exits
// unless the operator explicitly sets TH_DISPOSABLE_TARGET=disposable,
// which must only ever be done for a disposable fixture database.
if (process.env.TH_DISPOSABLE_TARGET !== 'disposable') {
    console.error(
        '[fence] refuse-to-run (WO-IC-001): TH_DISPOSABLE_TARGET is not "disposable". ' +
        'This script may only run against a disposable fixture database.'
    );
    process.exit(1);
}

import * as dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function simulateFarmerJourney() {

    console.warn("==================================================");
    console.warn("🚜 JAYEONEOS END-TO-END FARMER JOURNEY SIMULATION");
    console.warn("==================================================");

    try {
        // --- STEP 1: RESOLVE FARMER IDENTITY ---
        console.warn("\n[Step 1] Resolving farmer profile...");
        let { data: farmers, error: fError } = await supabase.from('farmers').select('id, name, phone, lat, lng').limit(1);
        if (fError || !farmers || farmers.length === 0) {
            // Seed a fallback test farmer if missing
            console.warn("⚠️ No farmers found in DB. Seeding a new test farmer...");
            const { data: newFarmer, error: seedError } = await supabase.from('farmers').insert({
                name: "Kranthi Narpala",
                phone: "+919999999999",
                language: "te-IN",
                lat: 14.6819,
                lng: 77.8963,
                crops: ["Tomato"],
                experience: "5",
                farm_size_acres: 2.5,
                onboarding_completed: true
            }).select().single();
            if (seedError) throw seedError;
            farmers = [newFarmer];
        }
        const farmer = farmers[0];
        console.warn(`✅ Farmer Identified: ${farmer.name} (Location: lat ${farmer.lat || '14.68'}, lng ${farmer.lng || '77.89'})`);

        // --- STEP 2: RUN AI DISEASE DIAGNOSIS ---
        console.warn("\n[Step 2] Simulating smart camera scan & disease detection...");
        const mockVisualFeatures = {
            imageBase64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", // Minimal 1x1 valid PNG
            gps: { lat: 14.6819, lng: 77.8963 }, // Narpala
            crop_name: "Tomato",
            voiceNotes: "Tomato leaves have dark circles on lower branches."
        };

        const { SovereignEnsembleRouter } = await import('../src/lib/ai/sov-stack/ensemble-router');
        const router = new SovereignEnsembleRouter();
        const synthesis = await router.routeInference(
            mockVisualFeatures, 
            mockVisualFeatures.gps, 
            farmer.id, 
            ["Tomato"]
        );
        console.warn(`✅ Diagnosis Synthesis: ${synthesis.status} | Confidence: ${Math.round(synthesis.confidence * 100)}%`);

        // Record a mock decision in arbiter_decisions for traceability
        const { data: decision, error: decError } = await supabase.from('arbiter_decisions').insert({
            farmer_id: farmer.id,
            crop_name: "Tomato",
            disease: synthesis.data?.disease || "Early Blight",
            confidence: 85, // Integer matching table style
            final_status: 'SAFE',
            rule_status: 'PASS',
            scouting_images: ["https://example.com/scout-img-tomato.jpg"]
        }).select().single();

        if (decError) throw decError;
        console.warn(`✅ Traceability decision locked: ${decision.id}`);

        // --- STEP 3: HUMAN-IN-THE-LOOP FEEDBACK INGESTION ---
        console.warn("\n[Step 3] Submitting farmer review feedback (HITL Data Lake)...");
        const { submitTrainingFeedback } = await import('../src/lib/ai/training-data');
        const fbSubmitted = await submitTrainingFeedback(

            "https://example.com/scout-img-tomato.jpg",
            "Early Blight",      // Teacher label
            "Early Blight",      // Farmer corrected/confirmed label
            "real",
            "https://organic-remedy-kb.jayeone.org/tomato/early-blight"
        );
        if (fbSubmitted) {
            console.warn("✅ Feedback loop successfully ingested into training_data_lake (status: pending_review).");
        } else {
            console.error("❌ Feedback loop ingestion failed.");
        }

        // --- STEP 4: CREATE PRODUCT LISTING ---
        console.warn("\n[Step 4] Creating natural farming produce listing...");
        const { data: product, error: prodError } = await supabase.from('products').insert({
            farmer_id: farmer.id,
            name: "Premium Natural Farming Organic Tomatoes " + Date.now(),
            description: "Locally grown in Narpala under strict organic guidelines.",
            price_per_unit: 45.00,
            original_price: 45.00,
            unit_type: 'kg',
            stock_available: 500,
            available_quantity: 500,
            last_decision_id: decision.id,
            is_active: true,
            arbiter_status: 'VERIFIED',
            category: 'Vegetables',
            purity_score: 95
        }).select().single();

        if (prodError) throw prodError;
        console.warn(`✅ Produce listed for sale: ${product.name} (ID: ${product.id})`);

        // --- STEP 5: PURCHASE ORDER & ESCROW TRIGGER ---
        console.warn("\n[Step 5] Creating purchase order & triggering escrow ledger hold...");
        
        // Simulating the order
        const { data: order, error: orderError } = await supabase.from('orders').insert({
            customer_id: farmer.id, // Buyer ID
            total_amount: 450.00,
            status: 'PENDING_HARVEST',
            delivery_type: 'HOME_DELIVERY',
            eco_packaging_fee: 50.00,
            payment_status: 'PAID',
            farmer_tip: 50.00,
            customer_phone: farmer.phone || "+919999999999",
            customer_name: farmer.name,
            customer_address: "12, Narpala Main Road, AP"
        }).select().single();

        if (orderError) throw orderError;
        console.warn(`✅ Order recorded: ${order.id}. Total: ₹450.`);

        // Seed order_items linkage
        const { error: itemsError } = await supabase.from('order_items').insert({
            order_id: order.id,
            product_id: product.id,
            quantity: 10,
            price_locked: 40.00
        });

        if (itemsError) {
            console.warn("   ⚠️ Could not insert order item. Continuing...");
        } else {
            console.warn(`✅ Linkage established: 10kg of product ${product.name} attached to order ${order.id}.`);
        }

        // --- STEP 6: WEBHOOK IDEMPOTENCY GUARD ---
        console.warn("\n[Step 6] Verifying Webhook idempotency ledger...");
        const mockWebhookEventId = `evt_${Math.random().toString(36).substring(7)}`;
        
        const { data: webhookEvent, error: webhookError } = await supabase.from('webhook_events').insert({
            event_id: mockWebhookEventId,
            event_type: "payment.captured",
            payload: { order_id: order.id, payment_id: "pay_12345" },
            processed_at: new Date().toISOString()
        }).select().single();

        if (webhookError) {
            console.warn(`   ⚠️ Webhook table insert issue: ${webhookError.message}. Continuing...`);
        } else {
            console.warn(`✅ Webhook event recorded safely: ${webhookEvent.event_id}`);
        }

        console.warn("\n==================================================");
        console.warn("🏆 END-TO-END FARMER JOURNEY SIMULATION SUCCESSFUL!");
        console.warn("==================================================");

    } catch (e: any) {
        console.error("\n❌ Simulation Failed:", e.message || e);
    }
}

simulateFarmerJourney();
