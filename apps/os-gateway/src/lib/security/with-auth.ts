import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import type { User } from '@supabase/supabase-js';

export interface AuthenticatedSession {
  userId: string;
  user: User;
  role: 'farmer' | 'customer' | 'admin';
}

type AuthResult =
  | { ok: true; value: AuthenticatedSession }
  | { ok: false; error: NextResponse };

const supabaseAnon = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

async function authenticate(
  req: Request,
  expectedRole: 'farmer' | 'customer' | 'admin'
): Promise<AuthResult> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return {
      ok: false,
      error: NextResponse.json({ error: 'Missing authorization' }, { status: 401 }),
    };
  }

  const token = authHeader.replace('Bearer ', '');
  const { data, error } = await supabaseAnon.auth.getUser(token);

  if (error || !data.user) {
    return {
      ok: false,
      error: NextResponse.json({ error: 'Invalid session' }, { status: 401 }),
    };
  }

  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .single();

  if (!profile?.role) {
    return {
      ok: false,
      error: NextResponse.json({ error: 'Role not configured' }, { status: 403 }),
    };
  }

  const userRole = profile.role;

  if (userRole !== expectedRole) {
    return {
      ok: false,
      error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  return {
    ok: true,
    value: { userId: data.user.id, user: data.user, role: userRole as 'farmer' | 'customer' | 'admin' },
  };
}

type Handler = (
  session: AuthenticatedSession,
  req: NextRequest,
  ctx?: unknown
) => Promise<Response>;

export function withFarmerAuth(handler: Handler) {
  return async (req: NextRequest, ctx?: unknown): Promise<Response> => {
    const result = await authenticate(req, 'farmer');
    if (!result.ok) return result.error;
    return handler(result.value, req, ctx);
  };
}

export function withCustomerAuth(handler: Handler) {
  return async (req: NextRequest, ctx?: unknown): Promise<Response> => {
    const result = await authenticate(req, 'customer');
    if (!result.ok) return result.error;
    return handler(result.value, req, ctx);
  };
}

export function withAdminAuth(handler: Handler) {
  return async (req: NextRequest, ctx?: unknown): Promise<Response> => {
    const result = await authenticate(req, 'admin');
    if (!result.ok) return result.error;
    return handler(result.value, req, ctx);
  };
}
