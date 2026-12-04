import { supabase } from '../lib/supabaseClient.js';

async function edgeError(error, fallback) {
  if (error?.context instanceof Response) {
    try {
      const body = await error.context.clone().json();
      if (body?.error) return body.error;
    } catch (_ignored) {}
  }
  if (error?.context?.error) return error.context.error;
  if (error?.data?.error) return error.data.error;
  const message = error?.message;
  if (message && !message.toLowerCase().includes('edge function returned')) return message;
  return fallback;
}

export async function register(username, password) {
  const { data, error } = await supabase.functions.invoke('username-signup', { body: { username, password } });
  if (error) throw new Error(await edgeError(error, 'Unable to create account.'));
  if (data?.session) await supabase.auth.setSession(data.session);
  return data;
}

export async function login(username, password) {
  const { data, error } = await supabase.functions.invoke('username-login', { body: { username, password } });
  if (error) throw new Error(await edgeError(error, 'Invalid username or password.'));
  if (!data?.session) throw new Error(data?.error || 'Invalid username or password.');
  await supabase.auth.setSession(data.session);
  return data;
}

export function logout() {
  return supabase.auth.signOut();
}

export function onAuthState(callback) {
  return supabase.auth.onAuthStateChange((_event, session) => callback(session));
}

export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function getProfile(session) {
  if (!session?.user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, bio, avatar_url, social_link_1, social_link_2, account_status')
    .eq('id', session.user.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}
