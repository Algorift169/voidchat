import { supabase } from '../lib/supabaseClient.js';

export async function getGlobalRoom() {
  const { data, error } = await supabase
    .from('chat_rooms')
    .select('id, name, description')
    .eq('name', 'Global Chat')
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

export async function loadMessages(roomId, before) {
  let query = supabase
    .from('chat_history')
    .select('*')
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).reverse();
}

export async function sendMessage(roomId, content, replyToMessageId = null) {
  const parameters = {
    p_room_id: roomId,
    p_content: content
  };
  if (replyToMessageId) parameters.p_reply_to_message_id = replyToMessageId;
  const { data, error } = await supabase.rpc('send_message', parameters);
  if (error) throw error;
  return data;
}

export async function loadMessageById(messageId) {
  const { data, error } = await supabase
    .from('chat_history')
    .select('*')
    .eq('id', messageId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export function subscribeToMessages(roomId, onMessage) {
  const mountId = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  return supabase
    .channel(`room:${roomId}:${mountId}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'messages',
      filter: `room_id=eq.${roomId}`
    }, onMessage)
    .subscribe();
}
