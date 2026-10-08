import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { GET as getProducts } from '../app/api/public/products/route';

// Mock Supabase environment variables so the client initializes
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';

// 1. Configure MSW to intercept Supabase REST API calls (MSW v2 syntax:
//    `http` handlers returning HttpResponse; the previous `rest`/`res(ctx)`
//    v1 API no longer exists in the installed msw ^2.15)
const server = setupServer(
  http.get('https://mocked-project.supabase.co/rest/v1/products', () => {
    // 🔥 CHAOS INJECTION: Simulate a complete database outage (HTTP 500)
    return HttpResponse.json(
      { message: 'Database connection failed' },
      { status: 500 }
    );
  })
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('Chaos Engineering: API Resilience (MSW)', () => {
  it('should gracefully handle Supabase HTTP 500 Outages without crashing the Node process', async () => {
    // Execute the route handler while MSW is forcing a 500 error on Supabase
    const mockRequest = new Request('https://mock.com/api/public/products');
    const response = await getProducts(mockRequest as any);
    const data = await response.json();

    // The API should NOT crash. It should catch the error and return a graceful 500 payload
    // Note: our apiError utility returns a 500 status by default.
    expect(response.status).toBe(500);
    expect(data.success).toBe(false);
    expect(data.error).toBe('Unable to fetch products.');
  });
});
