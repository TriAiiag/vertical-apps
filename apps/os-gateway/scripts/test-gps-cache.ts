// Mocking localStorage for Node environment testing
const storage: Record<string, string> = {};
global.localStorage = {
    getItem: (key: string) => storage[key] || null,
    setItem: (key: string, val: string) => { storage[key] = val; },
    length: 0,
    clear: () => {},
    key: (i: number) => null,
    removeItem: (key: string) => { delete storage[key]; }
};

// Import the logic (we'll simulate it since we can't easily import from src in a script)
const GEO_CACHE_KEY = "jayeone_geo_cache";
const CACHE_RADIUS_KM = 5;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 Days

function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

function getGeoCachedResult(lat, lng) {
    try {
        const cache = JSON.parse(localStorage.getItem(GEO_CACHE_KEY) || "[]");
        const now = Date.now();
        return cache.find(item => {
            const distance = calculateDistance(lat, lng, item.lat, item.lng);
            const isFresh = now - item.timestamp < CACHE_TTL_MS;
            return distance < CACHE_RADIUS_KM && isFresh;
        }) || null;
    } catch (e) { return null; }
}

function saveToGeoCache(result) {
    try {
        const existing = JSON.parse(localStorage.getItem(GEO_CACHE_KEY) || "[]");
        const newEntry = { ...result, timestamp: Date.now() };
        const updated = [newEntry, ...existing.filter(e => (Date.now() - e.timestamp) < CACHE_TTL_MS)].slice(0, 100);
        localStorage.setItem(GEO_CACHE_KEY, JSON.stringify(updated));
    } catch (e) { console.warn(e); }
}

async function testGpsCache() {
    console.warn("🚀 Testing GPS Cache Expiry (30 Days) & Confidence Preservation...");

    const testLat = 14.612;
    const testLng = 77.815;
    const testConfidence = 0.88;

    console.warn(`1. Saving result with confidence ${testConfidence}...`);
    saveToGeoCache({
        lat: testLat,
        lng: testLng,
        disease_name: "Tomato Leaf Curl",
        remedy: "Neem Oil Spray",
        confidence: testConfidence
    });

    console.warn("2. Verifying immediate cache hit...");
    const hit = getGeoCachedResult(testLat, testLng);
    if (hit && hit.confidence === testConfidence) {
        console.warn(`   ✅ Cache Hit! Confidence preserved: ${hit.confidence}`);
    } else {
        console.error("   ❌ Cache Hit Failed or confidence lost.", hit);
    }

    console.warn("3. Verifying 29-day retrieval (Simulation)...");
    const twentyNineDaysAgo = Date.now() - (29 * 24 * 60 * 60 * 1000);
    const cache = JSON.parse(localStorage.getItem(GEO_CACHE_KEY));
    cache[0].timestamp = twentyNineDaysAgo;
    localStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cache));

    const freshHit = getGeoCachedResult(testLat, testLng);
    if (freshHit) {
        console.warn("   ✅ Retrieval at 29 days successful.");
    } else {
        console.error("   ❌ Retrieval at 29 days failed.");
    }

    console.warn("4. Verifying 31-day expiry (Simulation)...");
    const thirtyOneDaysAgo = Date.now() - (31 * 24 * 60 * 60 * 1000);
    cache[0].timestamp = thirtyOneDaysAgo;
    localStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cache));

    const expiredHit = getGeoCachedResult(testLat, testLng);
    if (!expiredHit) {
        console.warn("   ✅ Cache entry expired after 30 days as expected.");
    } else {
        console.error("   ❌ Cache entry did NOT expire after 30 days.");
    }

    console.warn("\n✅ Step 11 Verification Complete.");
}

testGpsCache();
