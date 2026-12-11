import { supabase } from '../lib/supabaseClient.js';
import { subscribeChannel } from './subscribeChannel.js';

const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏'];
const TABLES = {
  universal: 'message_reactions',
  private: 'private_message_reactions',
  room: 'room_message_reactions'
};

export { REACTION_EMOJIS };

export async function getMessageReactions(type, messageIds, userId) {
  if (!messageIds.length) return new Map();
  const table = getTable(type);
  const { data, error } = await supabase
    .from(table)
    .select('message_id, user_id, emoji')
    .in('message_id', messageIds);
  if (error) throw error;

  const grouped = new Map();
  for (const reaction of data || []) {
    let messageReactions = grouped.get(reaction.message_id);
    if (!messageReactions) {
      messageReactions = new Map();
      grouped.set(reaction.message_id, messageReactions);
    }
    const summary = messageReactions.get(reaction.emoji) || { emoji: reaction.emoji, count: 0, selected: false };
    summary.count += 1;
    summary.selected ||= reaction.user_id === userId;
    messageReactions.set(reaction.emoji, summary);
  }
  return grouped;
}

export async function toggleMessageReaction(type, message, profileId, emoji) {
  if (!REACTION_EMOJIS.includes(emoji)) throw new Error('Unsupported reaction.');
  const table = getTable(type);
  let query = supabase
    .from(table)
    .select('id')
    .eq('message_id', message.message_id)
    .eq('user_id', profileId)
    .eq('emoji', emoji);
  if (type === 'room') query = query.eq('room_id', message.room_id);
  if (type === 'private') {
    query = query.eq('sender_id', message.sender_id).eq('recipient_id', message.recipient_id);
  }
  const { data: existing, error: lookupError } = await query.maybeSingle();
  if (lookupError) throw lookupError;
  if (existing) {
    const { error } = await supabase.from(table).delete().eq('id', existing.id);
    if (error) throw error;
    return;
  }

  const row = { message_id: message.message_id, user_id: profileId, emoji };
  if (type === 'room') row.room_id = message.room_id;
  if (type === 'private') {
    row.sender_id = message.sender_id;
    row.recipient_id = message.recipient_id;
  }
  const { error } = await supabase.from(table).insert(row);
  if (error) throw error;
}

export async function subscribeToMessageReactions(type, profile, onChange, roomId = null) {
  const table = getTable(type);
  const channel = supabase.channel(`message-reactions:${type}:${profile.id}:${crypto.randomUUID()}`);
  const receive = (payload) => {
    const reaction = payload.new?.message_id ? payload.new : payload.old;
    if (reaction?.message_id) {
      Promise.resolve(onChange(reaction.message_id)).catch((error) => {
        console.error('Unable to refresh message reactions.', error);
      });
    }
  };
  if (type === 'private') {
    for (const field of ['sender_id', 'recipient_id']) {
      channel.on('postgres_changes', {
        event: '*',
        schema: 'public',
        table,
        filter: `${field}=eq.${profile.id}`
      }, receive);
    }
  } else {
    channel.on('postgres_changes', {
      event: '*',
      schema: 'public',
      table,
      ...(type === 'room' && roomId ? { filter: `room_id=eq.${roomId}` } : {})
    }, receive);
  }
  return subscribeChannel(channel);
}

function getTable(type) {
  const table = TABLES[type];
  if (!table) throw new Error('Unsupported message type.');
  return table;
}
