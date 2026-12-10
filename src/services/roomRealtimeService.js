import { supabase } from '../lib/supabaseClient.js';
import { saveRoomMessage } from './roomChatStorageService.js';
import { subscribeChannel } from './subscribeChannel.js';

export function roomBroadcastChannel(profile, roomId, onMessage) {
  const channel = supabase.channel(`room-broadcast:${roomId}`, {
    config: { broadcast: { self: false } }
  });
  channel.on('broadcast', { event: 'message' }, ({ payload }) => {
    if (payload.room_id !== roomId || payload.sender_id === profile.id) return;
    onMessage(payload);
  });
  return { channel, ready: subscribeChannel(channel) };
}

export async function sendRoomBroadcast(channel, profile, roomId, content) {
  const message = {
    message_id: crypto.randomUUID(),
    room_id: roomId,
    sender_id: profile.id,
    sender_username: profile.display_name || profile.username,
    content,
    created_at: new Date().toISOString(),
    direction: 'outgoing'
  };
  const status = await channel.send({ type: 'broadcast', event: 'message', payload: message });
  if (status !== 'ok') throw new Error('Room message could not be delivered.');
  await saveRoomMessage(message);
  return message;
}
