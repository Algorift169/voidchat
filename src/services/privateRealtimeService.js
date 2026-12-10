import { supabase } from '../lib/supabaseClient.js';
import { privateConversationId, savePrivateMessage } from './privateChatService.js';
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
  return subscribeChannel(channel);
}

export async function sendPrivateBroadcast(profile, recipient, content) {
  const conversationId = privateConversationId(profile.id, recipient.id);
  const message = {
    message_id: crypto.randomUUID(),
    conversation_id: conversationId,
    sender_id: profile.id,
    recipient_id: recipient.id,
    sender_username: profile.display_name || profile.username,
    sender_avatar_url: profile.avatar_url || null,
    recipient_username: recipient.display_name || recipient.username,
    recipient_avatar_url: recipient.avatar_url || null,
    content,
    created_at: new Date().toISOString(),
    direction: 'outgoing',
    status: 'sending',
    read: true
  };

  await savePrivateMessage({ ...message, recipient_id: recipient.id, recipient_username: recipient.username, recipient_avatar_url: recipient.avatar_url || null });
  const inboxChannel = supabase.channel(`private-inbox:${recipient.id}`);
  try {
    await subscribeChannel(inboxChannel);
    const status = await inboxChannel.send({ type: 'broadcast', event: 'message', payload: message });
    if (status !== 'ok') throw new Error('Private message could not be sent.');
    message.status = 'sent';
    await savePrivateMessage({ ...message, recipient_id: recipient.id, recipient_username: recipient.username, recipient_avatar_url: recipient.avatar_url || null });
    return message;
  } catch (error) {
    message.status = 'failed';
    await savePrivateMessage({ ...message, recipient_id: recipient.id, recipient_username: recipient.username, recipient_avatar_url: recipient.avatar_url || null });
    throw error;
  } finally {
    await supabase.removeChannel(inboxChannel);
  }
}
