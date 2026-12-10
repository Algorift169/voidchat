import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, json } from '../_shared/cors.ts';

const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS_PER_WINDOW = 10;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  for (const [key, entry] of attempts.entries()) {
    if (entry.resetAt <= now) attempts.delete(key);
  }
  const record = attempts.get(ip);
  if (record && record.resetAt > now && record.count >= MAX_ATTEMPTS_PER_WINDOW) {
    return true;
  }
  if (!record || record.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    record.count += 1;
  }
  return false;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(request) });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, request);

  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    if (isRateLimited(ip)) {
      return json({ error: 'Too many attempts. Please try again later.' }, 429, request);
    }

    const { username, password } = await request.json();
    if (typeof username !== 'string' || typeof password !== 'string') {
      return json({ error: 'Invalid username or password.' }, 400, request);
    }

    const normalized = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(normalized) || password.length < 1 || password.length > 72) {
      return json({ error: 'Invalid username or password.' }, 401, request);
    }

    const url = Deno.env.get('SUPABASE_URL')!;
    const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(url, serviceRole, { auth: { persistSession: false } });
    const email = `${normalized}@users.voidchat.invalid`;
    const login = await admin.auth.signInWithPassword({ email, password });

    if (login.error || !login.data.session) {
      return json({ error: 'Invalid username or password.' }, 401, request);
    }

    return json({ session: login.data.session, username: normalized }, 200, request);
  } catch (_error) {
    return json({ error: 'Invalid username or password.' }, 400, request);
  }
});
