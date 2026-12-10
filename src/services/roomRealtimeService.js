import { supabase } from '../lib/supabaseClient.js';
import { saveRoomMessage } from './roomChatStorageService.js';
import { subscribeChannel } from './subscribeChannel.js';

const roomChannels = new Map();

export function roomBroadcastChannel(profile, roomId, onMessage) {
  let connection = roomChannels.get(roomId);
  if (!connection) {
    const channel = supabase.channel(`room-broadcast:${roomId}`, {
      config: { broadcast: { self: false } }
    });
    connection = { channel, callbacks: new Set(), references: 0 };
    channel.on('broadcast', { event: 'message' }, async ({ payload }) => {
      if (payload.room_id !== roomId || payload.sender_id === profile.id) return;
      for (const callback of [...connection.callbacks]) {
        try {
          await callback.onMessage(payload);
        } catch (error) {
          console.error('Room message handler failed.', error);
        }
      }
    });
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
