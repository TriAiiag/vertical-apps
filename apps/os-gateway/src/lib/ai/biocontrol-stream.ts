import { BiocontrolContext } from "./geospatial-cache";
import { AI_TIMEOUTS } from '../config/ai-timeouts';

const BENEFICIAL_FAMILIES = [
    { family: 'Coccinellidae', role: 'Ladybug (aphid predator)' },
    { family: 'Chrysopidae', role: 'Lacewing (aphid/mite predator)' },
    { family: 'Syrphidae', role: 'Hoverfly (aphid predator)' },
    { family: 'Braconidae', role: 'Parasitic wasp (caterpillar parasitoid)' }
];

function buildBbox(lat: number, lng: number, km: number) {
    const deg = km / 111.0;
    const ld = deg / Math.max(Math.cos(lat * Math.PI / 180), 0.01);
    return { minLat: lat - deg, maxLat: lat + deg, minLng: lng - ld, maxLng: lng + ld };
}

export async function fetchBiocontrolContext(lat: number, lng: number): Promise<BiocontrolContext> {
    const bbox = buildBbox(lat, lng, 10);
    const familiesPresent: string[] = [];
    let total = 0;
    try {
        const results = await Promise.allSettled(BENEFICIAL_FAMILIES.map(({ family, role }) =>
            fetch(`https://api.gbif.org/v1/occurrence/search?family=${family}&decimalLatitude=${bbox.minLat.toFixed(4)},${bbox.maxLat.toFixed(4)}&decimalLongitude=${bbox.minLng.toFixed(4)},${bbox.maxLng.toFixed(4)}&hasCoordinate=true&limit=5`,
                { signal: AbortSignal.timeout(AI_TIMEOUTS.BIOCONTROL_API_MS) })
                .then(r => r.json()).then(d => ({ role, count: d.count || 0 }))));
        for (const r of results) {
            if (r.status === 'fulfilled' && r.value.count > 0) {
                familiesPresent.push(r.value.role);
                total += r.value.count;
            }
        }
    } catch { }
    return {
        beneficials_detected: familiesPresent.length > 0,
        families_present: familiesPresent,
        occurrence_count: total,
        override_signal: familiesPresent.length >= 2
    };
}
