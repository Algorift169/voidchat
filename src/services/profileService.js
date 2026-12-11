import { supabase } from '../lib/supabaseClient.js';

export async function getProfileById(profileId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, bio, avatar_url, social_link_1, social_link_2, account_status, created_at')
    .eq('id', profileId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateProfile(profileId, profile) {
  const { data, error } = await supabase
    .from('profiles')
    .update(profile)
    .eq('id', profileId)
    .select('id, username, display_name, bio, avatar_url, social_link_1, social_link_2, account_status')
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function uploadAvatar(profileId, file) {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, WebP, or GIF image.');
  }
  if (file.size > 5 * 1024 * 1024) throw new Error('Profile images must be 5 MB or smaller.');

  const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const path = `${profileId}/avatar-${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(path, file, { upsert: false, contentType: file.type, cacheControl: '3600' });
  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  return data.publicUrl;
}
