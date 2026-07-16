/**
 * JAYEONE OS - PHASE 6.1: GHOST GEOFENCE SERVICE WORKER
 * Handles background location monitoring and push notifications.
 */

const NARPAL_HUBS = [
    { id: "hub-1", name: "Narpala Central Relay", lat: 14.65, lng: 77.81 },
    { id: "hub-2", name: "Sector 4 Depot", lat: 14.66, lng: 77.82 }
];

self.addEventListener('install', () => {
    console.warn('📡 [SW-Geo] Service Worker Installed.');
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    console.warn('📡 [SW-Geo] Service Worker Activated. Claiming clients for Ghost Pulse.');
    event.waitUntil(self.clients.claim());

    // Ghost Pulse: Immediately request clients to send location
    self.clients.matchAll().then(clients => {
        clients.forEach(client => {
            client.postMessage({ type: 'GHOST_PULSE_INIT' });
        });
    });
});

// Haversine formula to calculate distance in KM
function getDistance(lat1, lon1, lat2, lon2) {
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

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'CHECK_GEOFENCE') {
        const { lat, lng } = event.data.location;
        console.warn(`📡 [SW-Geo] Checking Geofence for: ${lat}, ${lng}`);

        NARPAL_HUBS.forEach(hub => {
            const distance = getDistance(lat, lng, hub.lat, hub.lng);
            if (distance < 2) {
                console.warn(`🔔 [SW-Geo] Near ${hub.name}! Triggering Notification.`);
                self.registration.showNotification('Pulse Alert!', {
                    body: `You are near the ${hub.name}! Fresh 5x Nutrient Spinach is available for pickup.`,
                    icon: '/favicon.svg',
                    badge: '/favicon.svg',
                    tag: 'jayeone-geofence-' + hub.id
                });
            }
        });
    }
});
