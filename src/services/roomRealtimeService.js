import { supabase } from '../lib/supabaseClient.js';
import { normalizeRoomMessage, saveRoomMessage } from './roomChatStorageService.js';
import { subscribeChannel } from './subscribeChannel.js';

const roomChannels = new Map();

export function roomBroadcastChannel(profile, roomId, onMessage) {
  let connection = roomChannels.get(roomId);
  if (!connection) {
    const channel = supabase.channel(`room-broadcast:${roomId}`, {
      config: { broadcast: { self: false } }
    });
    connection = { channel, callbacks: new Set(), references: 0 };
    const dispatch = async (payload, isBroadcast = false) => {
      if (payload.room_id !== roomId || (isBroadcast && payload.sender_id === profile.id)) return;
      for (const callback of [...connection.callbacks]) {
        try {
          await callback.onMessage(payload);
        } catch (error) {
          console.error('Room message handler failed.', error);
        }
      }
    };
    channel.on('broadcast', { event: 'message' }, ({ payload }) => dispatch(payload, true));
    channel.on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'room_messages',
      filter: `room_id=eq.${roomId}`
    }, (payload) => dispatch({ ...normalizeRoomMessage(payload.new), _databaseEvent: payload.eventType }));
    connection.ready = subscribeChannel(channel);
    connection.ready.catch(() => {
      if (roomChannels.get(roomId) === connection) roomChannels.delete(roomId);
    });
    roomChannels.set(roomId, connection);
  }

  const registration = { onMessage };
  connection.callbacks.add(registration);
  connection.references += 1;
  let released = false;

  return {
    channel: connection.channel,
    ready: connection.ready,
    async release() {
      if (released) return;
      released = true;
      connection.callbacks.delete(registration);
      connection.references -= 1;
      if (connection.references === 0) {
        if (roomChannels.get(roomId) === connection) roomChannels.delete(roomId);
        await supabase.removeChannel(connection.channel);
      }
    }
  };
}

export async function sendRoomBroadcast(profile, roomId, content, replyToMessageId = null) {
  const row = {
    message_id: crypto.randomUUID(),
    room_id: roomId,
    sender_id: profile.id,
    content
  };
  if (replyToMessageId) row.reply_to_message_id = replyToMessageId;
  const { data, error } = await supabase
    .from('room_messages')
    .insert(row)
    .select('message_id, room_id, sender_id, content, created_at, edited_at, is_deleted, sender:profiles!room_messages_sender_id_fkey(username, display_name)')
    .single();
  if (error) throw error;
  const message = normalizeRoomMessage({
    ...data,
    reply_to_message_id: replyToMessageId,
    sender_username: profile.display_name || profile.username,
    direction: 'outgoing'
  });
  await saveRoomMessage(message);
  return message;
}
