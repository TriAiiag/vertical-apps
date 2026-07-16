import http from 'k6/http';
import { check, sleep } from 'k6';

// FINOPS SAFETY LIMITS:
// Hard-coded limits to prevent accidental cloud billing spikes on Vercel/Supabase
export const options = {
  vus: 1000,
  duration: '3m', // STRICT KILL-SWITCH: Script will absolutely terminate after 3 minutes.
  thresholds: {
    // 95% of requests must complete below 500ms
    http_req_duration: ['p(95)<500'], 
    // Error rate must be strictly less than 1%
    http_req_failed: ['rate<0.01'],   
  },
};

export default function loadTest() {
  // Use staging URL by default, allow override via environment variable for local testing
  const baseUrl = __ENV.API_URL || 'https://staging.jayeoneos.com';
  
  const res = http.get(`${baseUrl}/api/public/products`);
  
  check(res, {
    'is status 200': (r) => r.status === 200,
    'has successful body': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.success === true || Array.isArray(body.products) || typeof body.products !== 'undefined';
      } catch (e) {
        return false;
      }
    }
  });

  // Wait 1 second between iterations per VU to simulate realistic human browsing delay
  sleep(1);
}
