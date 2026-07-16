"use client";

import { useEffect } from "react";

export function SWRegistration() {
    useEffect(() => {
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('/sw-geo.js')
                .then(reg => {
                    console.warn('📡 [Service Worker] Registered:', reg.scope);

                    // Listen for the Ghost Pulse from the Activated SW
                    navigator.serviceWorker.addEventListener('message', (event) => {
                        if (event.data && event.data.type === 'GHOST_PULSE_INIT') {
                            console.warn('👻 [Ghost Pulse] SW Requested Immediate Location.');
                            if ('geolocation' in navigator) {
                                navigator.geolocation.getCurrentPosition((pos) => {
                                    if (navigator.serviceWorker.controller) {
                                        navigator.serviceWorker.controller.postMessage({
                                            type: 'CHECK_GEOFENCE',
                                            location: { lat: pos.coords.latitude, lng: pos.coords.longitude }
                                        });
                                    }
                                });
                            }
                        }
                    });
                })
                .catch(err => console.error('❌ [Service Worker] Registration failed:', err));
        }
    }, []);

    return null;
}
