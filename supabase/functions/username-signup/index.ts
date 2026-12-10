import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, json } from '../_shared/cors.ts';

const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_SIGNUPS_PER_WINDOW = 5;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  for (const [key, entry] of attempts.entries()) {
    if (entry.resetAt <= now) attempts.delete(key);
  }
  const record = attempts.get(ip);
  if (record && record.resetAt > now && record.count >= MAX_SIGNUPS_PER_WINDOW) {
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
      return json({ error: 'Too many signup attempts. Please try again later.' }, 429, request);
    }

    const { username, password } = await request.json();
    if (typeof username !== 'string' || typeof password !== 'string') {
      return json({ error: 'Invalid request.' }, 400, request);
    }

    const normalized = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(normalized)) {
      return json({ error: 'Use 3–24 letters, numbers, or underscores.' }, 400, request);
    }
    if (password.length < 8 || password.length > 72) {
      return json({ error: 'Password must be 8–72 characters.' }, 400, request);
    }

    const url = Deno.env.get('SUPABASE_URL')!;
    const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(url, serviceRole, { auth: { persistSession: false } });

    const { data: existing, error: lookupError } = await admin
      .from('profiles')
      .select('id')
      .eq('username_normalized', normalized)
      .maybeSingle();
    if (lookupError) return json({ error: 'Unable to create account.' }, 500, request);
    if (existing) return json({ error: 'That username is already taken.' }, 409, request);

    const email = `${normalized}@users.voidchat.invalid`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { voidchat_username: normalized }
    });

    if (error) {
      const msg = error.message?.toLowerCase() || '';
      if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
        return json({ error: 'That username is already taken.' }, 409, request);
      }
      return json({ error: 'Unable to create account.' }, 400, request);
    }

    const { error: profileError } = await admin.from('profiles').insert({
      id: data.user.id,
      username: normalized,
      username_normalized: normalized,
      account_status: 'active',
      role: 'member'
    });

    if (profileError) {
      await admin.auth.admin.deleteUser(data.user.id);
      if (profileError.code === '23505') {
        return json({ error: 'That username is already taken.' }, 409, request);
      }
      return json({ error: 'Unable to create account.' }, 400, request);
    }

    const login = await admin.auth.signInWithPassword({ email, password });
    if (login.error || !login.data.session) {
      return json({ error: 'Account created. Please sign in.' }, 201, request);
    }

    return json({ session: login.data.session, username: normalized }, 200, request);
  } catch (_error) {
    return json({ error: 'Unable to create account.' }, 400, request);
  }
});
