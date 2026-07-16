import { POST } from '../app/api/webhook/revalidate/route';
import { NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';

// Mock next/cache
jest.mock('next/cache', () => ({
  revalidatePath: jest.fn(),
}));

describe('Webhook Revalidate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should reject requests without authorization', async () => {
    const req = new NextRequest('http://localhost/api/webhook/revalidate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ type: 'UPDATE', table: 'products' })
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('should accept valid requests and revalidate path', async () => {
    // We expect process.env.SUPABASE_WEBHOOK_SECRET to be defined in tests, but let's just mock the env directly in the test if needed.
    process.env.SUPABASE_WEBHOOK_SECRET = 'test-secret';
    
    const req = new NextRequest('http://localhost/api/webhook/revalidate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'authorization': 'Bearer test-secret'
      },
      body: JSON.stringify({ type: 'UPDATE', table: 'products' })
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.revalidated).toBe(true);
    expect(revalidatePath).toHaveBeenCalledWith('/api/public/products');
  });
});
