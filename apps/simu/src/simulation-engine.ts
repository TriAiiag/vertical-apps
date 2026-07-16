// apps/simu/src/simulation-engine.ts
// Jayeone Sim2Real Engine - Bridges synthetic stress with live database evidence

export interface SimState {
    status: 'IDLE' | 'RUNNING' | 'PAUSED' | 'ERROR';
    activeFarmers: number;
    pendingReviews: number;
    disputesOpen: number;
    trustScoreAverage: number;
    lastTick: string | null;
}

export class JayeoneSimulator {
    private state: SimState = {
        status: 'IDLE',
        activeFarmers: 0,
        pendingReviews: 0,
        disputesOpen: 0,
        trustScoreAverage: 0,
        lastTick: null,
    };

    constructor() {
        console.log('🛡️ Jayeone Sim2Real Simulator Initialized');
    }

    async refreshState(supabase: any) {
        try {
            // Real part: Query live Supabase stats
            const { count: farmers } = await supabase.from('farmers').select('*', { count: 'exact', head: true });
            const { count: reviews } = await supabase.from('arbiter_decisions').select('*', { count: 'exact', head: true }).eq('review_status', 'pending');
            const { count: disputes } = await supabase.from('disputes').select('*', { count: 'exact', head: true }).eq('status', 'pending');
            
            // 🛡️ Compute statistical mean without ignoring records or consuming memory with full JSONs
            const { data: avgData } = await supabase
                .from('arbiter_decisions')
                .select('confidence')
                .filter('confidence', 'not.is', null);

            let avg = 0;
            if (avgData && avgData.length > 0) {
                const sum = avgData.reduce((acc: number, curr: any) => acc + (curr.confidence || 0), 0);
                avg = sum / avgData.length;
            }

            this.state = {
                ...this.state,
                activeFarmers: farmers || 0,
                pendingReviews: reviews || 0,
                disputesOpen: disputes || 0,
                trustScoreAverage: Math.round(avg * 100) / 100,
                status: 'RUNNING',
                lastTick: new Date().toISOString()
            };
            
            return this.state;
        } catch (e) {
            console.error('Sim sync error:', e);
            this.state.status = 'ERROR';
            return this.state;
        }
    }

    getState() {
        return this.state;
    }

    /**
     * Run a simulation tick
     * In Sprint 4, this simulates:
     * 1. A farmer submitting a scan (Arbiter Request)
     * 2. The system evaluating it (Arbiter Decision)
     * 3. Random human reviewer intervention
     */
    async runTick(supabase: any, gatewayUrl: string) {
        console.log('🎲 Simulating ecosystem tick...');
        
        try {
            // 1. Pick a random farmer from seed
            const { data: farmers } = await supabase.from('farmers').select('id, phone').limit(5);
            if (!farmers || farmers.length === 0) throw new Error("No seed farmers found");
            const farmer = farmers[Math.floor(Math.random() * farmers.length)];

            // 2. Simulate Scan Payload (Synchronized with production ArbiterRequest)
            const scanPayload = {
                flow_type: 'VISION',
                sync_id: `sim_${Date.now()}_${Math.random().toString(36).substring(7)}`,
                farmer_profile: {
                    farmer_id: farmer.id,
                    language: 'te-IN',
                    ppe_availability: 'basic_gloves',
                    market: 'IN_smallholder'
                },
                images: ["https://example.com/scan_frame_1.jpg"],
                lat: 17.3850,
                lng: 78.4867,
                crop_name: 'Tomato',
                is_live_capture: true
            };

            // 3. POST to Gateway Arbiter
            const res = await fetch(`${gatewayUrl}/api/arbiter`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(scanPayload)
            });
            const result = await res.json();

            console.log('✅ Tick processed:', result.success ? 'SAFE' : 'ERROR/PENDING');
            
            // Sync state back
            return await this.refreshState(supabase);
        } catch (err) {
            console.error('Tick execution failed:', err);
            return this.state;
        }
    }

    /**
     * Executes a deterministic Time-Travel Simulation for Escrow hold releases.
     * Artificially forces the system clock 49 hours into the future.
     */
    async simulateEscrowTimeTravel(supabase: any) {
        console.log('⏳ Starting deterministic Escrow Hold & Release (Time-Travel) Simulation...');
        try {
            // 1. Find or create a test farmer
            let { data: farmers } = await supabase.from('farmers').select('id').limit(1);
            if (!farmers || farmers.length === 0) {
                throw new Error("No farmers found to run time-travel simulation");
            }


            // 2. Insert a mock order in public.orders using a dynamic UUID to ensure audit-log compliance
            const orderId = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : 'f01b0000-0000-0000-0000-000000000001';

            console.log('📝 Creating a mock PAID order to trigger ESCROW_HOLD...');
            const { error: orderErr } = await supabase.from('orders').insert({
                id: orderId,
                customer_name: 'Test Customer',
                customer_phone: '9999999999',
                customer_address: '123 Test St',
                payment_status: 'PENDING',
                status: 'PENDING_HARVEST',
                total_amount: 500.00,
                farmer_tip: 50.00,
                created_at: new Date().toISOString()
            });
            if (orderErr) throw orderErr;

            // Get a product to attach to order item
            const { data: products } = await supabase.from('products').select('id, price_per_unit').limit(1);
            if (!products || products.length === 0) throw new Error("No products found to attach to test order");

            const { error: itemErr } = await supabase.from('order_items').insert({
                order_id: orderId,
                product_id: products[0].id,
                quantity: 2,
                price_locked: products[0].price_per_unit || 150.00
            });
            if (itemErr) throw itemErr;

            // Force trigger by updating order again to ensure AFTER UPDATE trigger processes it
            await supabase.from('orders').update({ payment_status: 'PAID' }).eq('id', orderId);

            // 3. Verify the ESCROW_HOLD ledger entries are created
            const { data: ledgerEntries, error: ledgerErr } = await supabase
                .from('wallet_ledgers')
                .select('*')
                .eq('order_id', orderId);
            
            if (ledgerErr) throw ledgerErr;
            console.log(`🔒 Escrow holds generated: ${ledgerEntries?.length} entries.`);
            
            // 4. Time travel! Call release_matured_escrows with 49 hours override
            const targetDate = new Date(Date.now() + 49 * 60 * 60 * 1000).toISOString();
            console.log(`✈️ Injecting time-travel target date: ${targetDate} (+49 hours)`);

            const { data: releaseData, error: rpcErr } = await supabase.rpc('release_matured_escrows', {
                target_date_override: targetDate
            });

            if (rpcErr) throw rpcErr;
            
            const releasedCount = Array.isArray(releaseData) 
                ? releaseData[0]?.released_count 
                : (releaseData as any)?.released_count || releaseData;

            console.log(`🔓 Instantly processed ${releasedCount} matured holds via time-travel RPC!`);

            // 5. Verify the escrow release ledger entry was created
            const { data: releasedEntries } = await supabase
                .from('wallet_ledgers')
                .select('*')
                .eq('order_id', orderId)
                .eq('transaction_type', 'ESCROW_RELEASE');

            const success = releasedEntries && releasedEntries.length > 0;
            console.log(`🏁 Time-travel escrow release verification: ${success ? '✅ SUCCESS' : '❌ FAILED'}`);

            return {
                success,
                releasedCount,
                orderId
            };
        } catch (err: any) {
            console.error('❌ Time-travel simulation failed:', err.message || err);
            return { success: false, error: err.message };
        }
    }
}
