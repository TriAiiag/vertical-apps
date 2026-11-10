import { NextResponse, NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { OpenMeteoWeatherAdapter } from '@/lib/adapters/open-meteo-weather-adapter';
import { marketStressEngine } from '@/lib/market/market-stress-engine';
import { requireCronSecret } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { withCronLock, flagReleaseUncertainResponse, alertReleaseUncertain } from '@/lib/cron/with-cron-lock';

export async function GET(req: NextRequest) {
    // 🛡️ SECURITY: Verify the request comes from an authorized cron caller
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    const result = await withCronLock('update-prices', 90, async () => {
        const supabase = getSupabaseServerAdmin();
        const weatherAdapter = new OpenMeteoWeatherAdapter();

        try {
            // 1. Get active disease cases in the last 7 days (District-wide signal)
            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

            const { data: diseaseData } = await supabase
                .from('arbiter_decisions')
                .select('final_diagnosis')
                .gte('created_at', sevenDaysAgo.toISOString())
                .not('final_diagnosis', 'eq', 'Healthy');

            // Group diseases to find the most prevalent one
            const diseaseCounts: Record<string, number> = {};
            diseaseData?.forEach((d: { final_diagnosis: string }) => {
                diseaseCounts[d.final_diagnosis] = (diseaseCounts[d.final_diagnosis] || 0) + 1;
            });

            const topDisease = Object.entries(diseaseCounts).sort((a, b) => b[1] - a[1])[0];
            const activeDisease = topDisease ? {
                label: topDisease[0],
                count: topDisease[1]
            } : { label: 'None', count: 0 };

            // 2. Fetch all active products WITH farmer location and current price
            const { data: products } = await supabase
                .from('products')
                .select('id, name, price_per_unit, original_price, farmer_id, farmers(lat, lng)')
                .eq('is_active', true);

            if (!products) return apiError('No products found');
            
            // 🛡️ BATCHING: Deduplicate locations to prevent timeouts at scale
            const locationMap = new Map<string, { lat: number; lng: number; weather?: any }>();
            for (const product of products) {
                const lat = (product.farmers as any)?.lat ?? 17.3850;
                const lng = (product.farmers as any)?.lng ?? 78.4867;
                const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
                if (!locationMap.has(key)) {
                    locationMap.set(key, { lat, lng });
                }
            }

            // Fetch weather for all unique locations in parallel
            await Promise.all(
                Array.from(locationMap.entries()).map(async ([key, loc]) => {
                    try {
                        const w = await weatherAdapter.fetchWeather(loc.lat, loc.lng);
                        locationMap.set(key, { ...loc, weather: w });
                    } catch (e) {
                        console.error(`[PriceUpdateCron] Failed weather fetch for ${key}:`, e);
                        // Fallback handled by adapter, but we ensure something exists
                        locationMap.set(key, { ...loc, weather: { temp: 32, humidity: 65, rainfall_mm_14d: 0 } });
                    }
                })
            );

            const updates = [];
            const logEntries = [];
            const notifications = [];

            for (const product of products) {
                const lat = (product.farmers as any)?.lat ?? 17.3850;
                const lng = (product.farmers as any)?.lng ?? 78.4867;
                const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
                // Null guard: fallback to defaults if parallel fetch had an edge-case miss
                const weather = locationMap.get(key)?.weather ?? { temp: 32, humidity: 65, rainfall_mm_14d: 0 };

                // Calculate predictive multiplier based on ecosystem stress
                const multiplier = marketStressEngine.calculateMultiplier(
                    product.name,
                    { humidityPercent: weather.humidity, tempCelsius: weather.temp },
                    { diseaseLabel: activeDisease.label, activeCasesInDistrict: activeDisease.count, transmissionRateMultiplier: 1.0 }
                );

                // Always apply multiplier to the ORIGINAL farmer-set price, not the current surged price
                const basePrice = product.original_price ?? product.price_per_unit;
                const newPrice = Math.round(basePrice * multiplier);
                const isSurged = multiplier > 1.0;
                let reason = null;
                if (activeDisease.count > 50) reason = `Disease Outbreak: ${activeDisease.label}`;
                else if (weather.humidity > 80) reason = `High Monsoon/Blight Risk`;

                updates.push(
                    supabase
                        .from('products')
                        .update({ 
                            price_per_unit: newPrice,
                            is_price_surged: isSurged,
                            surge_reason: reason
                        })
                        .eq('id', product.id)
                );

                logEntries.push({
                    product_id: product.id,
                    product_name: product.name,
                    old_price: product.price_per_unit,
                    new_price: newPrice,
                    weather_humidity: weather.humidity,
                    weather_temp: weather.temp,
                    active_disease: activeDisease.label,
                    active_disease_count: activeDisease.count,
                    is_surged: isSurged,
                    created_at: new Date().toISOString()
                });

                if (isSurged) {
                    notifications.push({
                        farmer_id: product.farmer_id,
                        type: 'PRICE_SURGE',
                        title: 'Your listing price was adjusted',
                        message: `Market conditions changed. Your ${product.name} price was updated to ₹${newPrice} to protect your earnings.`,
                        is_read: false,
                        created_at: new Date().toISOString(),
                    });
                }
            }

            // Execute all DB operations
            await Promise.all([
                ...updates,
                supabase.from('price_adjustment_log').insert(logEntries),
                notifications.length > 0 ? supabase.from('farmer_notifications').insert(notifications) : Promise.resolve()
            ]);

            return apiSuccess({
                updatedCount: products.length,
                surgedCount: notifications.length
            });

        } catch (error) {
            console.error('[PriceUpdateCron] Critical Error:', error);
            return apiError('Internal Server Error');
        }
    });

    // WO-CRON-TRUTH-001 (#158): every lock outcome is explicit now — a bare
    // null no longer exists (see CronLockOutcome in with-cron-lock.ts).
    if (result.status === 'completed') {
        return result.value;
    }
    if (result.status === 'skipped-lock-busy') {
        // HTTP 200 for scheduler compatibility; the body states the skip —
        // NOT a business success (AG review G-1 on PR #159: WO §3 requires a
        // lock-busy skip to be NON-success so external callers inspecting
        // body.success do not record a completed run for work that never ran).
        return NextResponse.json(
            {
                success: false,
                skipped: true,
                status: 'LOCKED',
                message: 'Concurrent job is active — this invocation performed no business work',
            },
            { status: 200 }
        );
    }
    if (result.status === 'acquire-failed') {
        console.error('[PriceUpdateCron] cron lock acquisition (Redis) failed:', result.error);
        return apiError('Cron lock acquisition failed (Redis unavailable)', 503);
    }
    if (result.status === 'handler-failed') {
        const err = result.error instanceof Error ? result.error : undefined;
        if (result.releaseError) {
            console.error('[PriceUpdateCron] lock release ALSO failed after handler failure:', result.releaseError);
        }
        console.error('[PriceUpdateCron] cron handler failed:', err ?? result.error);
        return apiError(`Cron handler failed: ${err?.message ?? String(result.error)}`, 500);
    }
    // completed-release-uncertain: the business work completed — return its
    // real response, flagged. No replay: the TTL is the fallback expiry.
    console.error(
        '[PriceUpdateCron] handler COMPLETED but Redis lock release failed — TTL fallback will clear the lock:',
        result.releaseError
    );
    flagReleaseUncertainResponse(result.value);
    // AG review C2 on PR #159: release uncertainty on direct routes
    // must be durably alertable — stdout alone is ephemeral and Vercel
    // Cron drops response headers. Warning-level Sentry capture, same
    // semantics as the monitored wrapper (withCronMonitoring).
    await alertReleaseUncertain('update-prices', result.releaseError);
    return result.value;
}
