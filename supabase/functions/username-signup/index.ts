import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, json } from '../_shared/cors.ts';

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const { username, password } = await request.json();
    if (typeof username !== 'string' || typeof password !== 'string') {
      return json({ error: 'Invalid request.' }, 400);
    }

    const normalized = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(normalized)) {
      return json({ error: 'Use 3–24 letters, numbers, or underscores.' }, 400);
    }
    if (password.length < 8 || password.length > 72) {
      return json({ error: 'Password must be 8–72 characters.' }, 400);
    }

    const url = Deno.env.get('SUPABASE_URL')!;
    const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(url, serviceRole, { auth: { persistSession: false } });

    const { data: existing, error: lookupError } = await admin
      .from('profiles')
      .select('id')
      .eq('username_normalized', normalized)
      .maybeSingle();
    if (lookupError) return json({ error: `Profile lookup failed: ${lookupError.message}` }, 500);
    if (existing) return json({ error: 'That username is already taken.' }, 409);

    const email = `${normalized}@users.voidchat.invalid`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { voidchat_username: normalized }
    });
    if (error) return json({ error: `Auth account creation failed: ${error.message}` }, 400);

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
        return json({ error: 'That username is already taken.' }, 409);
      }
      return json({ error: `Profile creation failed: ${profileError.message}` }, 400);
    }

    const login = await admin.auth.signInWithPassword({ email, password });
    if (login.error || !login.data.session) {
      return json({ error: 'Account created. Please sign in.' }, 201);
    }

    return json({ session: login.data.session, username: normalized });
  } catch (_error) {
    return json({ error: 'Unable to create account.' }, 400);
  }
});
