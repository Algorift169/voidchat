import { supabase } from '../lib/supabaseClient.js';
import { cachePrivateDatabaseMessage, privateConversationId, savePrivateMessage } from './privateChatService.js';
import { subscribeChannel } from './subscribeChannel.js';

export async function conversationChannel(profile, recipient, onMessage, onDelivered = null) {
  const conversationId = privateConversationId(profile.id, recipient.id);
  const channelName = `private:${conversationId}`;
  const channel = supabase.channel(channelName, { config: { broadcast: { self: false } } });

  channel.on('broadcast', { event: 'message' }, ({ payload }) => {
    if (payload.conversation_id !== conversationId) return;
    if (payload.sender_id !== recipient.id || payload.recipient_id !== profile.id) return;
    onMessage(payload);
  });

  channel.on('broadcast', { event: 'delivered' }, ({ payload }) => {
    if (payload.conversation_id && payload.conversation_id !== conversationId) return;
    onDelivered?.(payload);
  });

  await subscribeChannel(channel);
  return { channel, conversationId };
}

export async function privateInboxChannel(profile, onMessage) {
  const channel = supabase.channel(`private-inbox:${profile.id}`, {
    config: { broadcast: { self: false } }
  });
  channel.on('broadcast', { event: 'message' }, ({ payload }) => {
    if (payload.recipient_id !== profile.id) return;
    onMessage(payload);
  });
  channel.on('postgres_changes', {
    event: 'INSERT',
    schema: 'public',
    table: 'private_messages',
    filter: `recipient_id=eq.${profile.id}`
  }, (payload) => {
    onMessage({ ...payload.new, _databaseEvent: payload.eventType });
  });
  channel.on('postgres_changes', {
    event: 'UPDATE',
    schema: 'public',
    table: 'private_messages',
    filter: `sender_id=eq.${profile.id}`
  }, (payload) => {
    onMessage({ ...payload.new, _databaseEvent: payload.eventType });
  });
  channel.on('postgres_changes', {
    event: 'UPDATE',
    schema: 'public',
    table: 'private_messages',
    filter: `recipient_id=eq.${profile.id}`
  }, (payload) => {
    onMessage({ ...payload.new, _databaseEvent: payload.eventType });
  });
  return subscribeChannel(channel);
}

export async function sendPrivateMessage(profile, recipient, content, replyToMessageId = null) {
  const message = {
    message_id: crypto.randomUUID(),
    conversation_id: privateConversationId(profile.id, recipient.id),
    sender_id: profile.id,
    recipient_id: recipient.id,
    sender_username: profile.display_name || profile.username,
    sender_avatar_url: profile.avatar_url || null,
    recipient_username: recipient.display_name || recipient.username,
    recipient_handle: recipient.username,
    recipient_avatar_url: recipient.avatar_url || null,
    content,
    reply_to_message_id: replyToMessageId,
    created_at: new Date().toISOString(),
    direction: 'outgoing',
    status: 'sending',
    read: true
  };

  await savePrivateMessage({ ...message, recipient_id: recipient.id, recipient_username: recipient.display_name || recipient.username, recipient_handle: recipient.username, recipient_avatar_url: recipient.avatar_url || null });
  let data;
  try {
    const row = {
      message_id: message.message_id,
      sender_id: profile.id,
      recipient_id: recipient.id,
      content
    };
    if (replyToMessageId) row.reply_to_message_id = replyToMessageId;
    const result = await supabase
      .from('private_messages')
      .insert(row)
      .select('message_id, sender_id, recipient_id, content, created_at, edited_at, is_deleted, read_at')
      .single();
    if (result.error) throw result.error;
    data = result.data;
  } catch (error) {
    message.status = 'failed';
    await savePrivateMessage({ ...message, recipient_id: recipient.id, recipient_username: recipient.display_name || recipient.username, recipient_handle: recipient.username, recipient_avatar_url: recipient.avatar_url || null });
    throw error;
  }
  return cachePrivateDatabaseMessage({ ...data, reply_to_message_id: replyToMessageId, sender: profile, recipient }, profile);
}
