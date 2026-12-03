import { supabase } from '../lib/supabaseClient.js';

export async function reportMessage(messageId, reason) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error('Authentication required.');
  const { error } = await supabase.from('message_reports').insert({
    message_id: messageId,
    reporter_id: userData.user.id,
    reason
  });
  if (error) {
    if (error.code === '23505') throw new Error('You have already reported this message.');
    throw error;
  }
}
