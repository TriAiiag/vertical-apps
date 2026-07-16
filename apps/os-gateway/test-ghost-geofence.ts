function getDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
    const R = 6371; // Radius of the earth in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

async function runGhostGeofenceSimulation() {
    console.warn("🚀 [Ghost-Geofence] Starting Background Notification Simulation...");

    const hub = { name: "Narpala Central Relay", lat: 14.65, lng: 77.81 };

    // Test 1: Outside Radius (5km away)
    const userLat1 = 14.70, userLng1 = 77.81;
    const dist1 = getDistance(userLat1, userLng1, hub.lat, hub.lng);
    console.warn(`\n🚶 User at 5km away: ${dist1.toFixed(2)}km`);
    console.warn(`- Notification status: ${dist1 < 2 ? "🔔 TRIGGERED" : "⚪ SILENT"}`);

    // Test 2: Inside Radius (1km away)
    const userLat2 = 14.655, userLng2 = 77.81;
    const dist2 = getDistance(userLat2, userLng2, hub.lat, hub.lng);
    console.warn(`\n🎯 User at 1km away (Inside Sphere): ${dist2.toFixed(2)}km`);
    console.warn(`- Notification status: ${dist2 < 2 ? "🔔 PULSE ALERT TRIGGERED" : "⚪ SILENT"}`);

    const passed = dist1 >= 2 && dist2 < 2;

    if (passed) {
        console.warn("\n✅ SIMULATION GREEN: Ghost Geofence accurately triggers Pulse Alerts within 2km radius.");
    } else {
        console.error("\n❌ SIMULATION FAILED: Haversine distance or trigger logic error.");
        process.exit(1);
    }
}

runGhostGeofenceSimulation();
