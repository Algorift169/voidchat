import { supabase } from '../lib/supabaseClient.js';
import { isReplyColumnUnavailable } from './replySchemaSupport.js';

const DB_NAME = 'voidchat-private';
const DB_VERSION = 2;
const privateMessageSyncs = new Map();
let privateReplyColumnAvailable = true;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('conversations')) {
        db.createObjectStore('conversations', { keyPath: 'conversation_id' });
      }
      if (!db.objectStoreNames.contains('messages')) {
        const messages = db.createObjectStore('messages', { keyPath: 'message_id' });
        messages.createIndex('conversation_id', 'conversation_id', { unique: false });
        messages.createIndex('created_at', 'created_at', { unique: false });
      }
      if (!db.objectStoreNames.contains('hiddenMessages')) {
        db.createObjectStore('hiddenMessages', { keyPath: 'message_id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transaction(db, storeNames, mode) {
  return db.transaction(storeNames, mode);
}

export async function savePrivateMessage(message) {
  const db = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const tx = transaction(db, ['messages', 'conversations', 'hiddenMessages'], 'readwrite');
      const messagesStore = tx.objectStore('messages');
      const conversationStore = tx.objectStore('conversations');
      tx.objectStore('hiddenMessages').get(message.message_id).onsuccess = (hiddenEvent) => {
        if (hiddenEvent.target.result) return;
        messagesStore.get(message.message_id).onsuccess = (messageEvent) => {
          const previousMessage = messageEvent.target.result;
          const savedMessage = { ...previousMessage, ...message };
          messagesStore.put(savedMessage);
          conversationStore.get(message.conversation_id).onsuccess = (conversationEvent) => {
            const previousConversation = conversationEvent.target.result;
            const conversation = previousConversation || {
              conversation_id: message.conversation_id,
              recipient_id: message.recipient_id,
              recipient_username: message.recipient_username,
              recipient_handle: message.recipient_handle,
              recipient_avatar_url: message.recipient_avatar_url || null,
              unread: 0
            };
            const isLatest = !previousConversation
              || new Date(message.created_at) >= new Date(previousConversation.last_message_at || 0);
            if (isLatest) {
              conversation.last_message = message.deleted ? 'Unsent message' : message.content;
              conversation.last_message_at = message.created_at;
              conversation.recipient_username = message.recipient_username || conversation.recipient_username;
              conversation.recipient_handle = message.recipient_handle || conversation.recipient_handle;
              conversation.recipient_avatar_url = message.recipient_avatar_url ?? conversation.recipient_avatar_url ?? null;
            }
            if (!previousMessage && message.direction === 'incoming' && !message.read) {
              conversation.unread = (conversation.unread || 0) + 1;
            } else if (previousMessage?.direction === 'incoming' && !previousMessage.read && message.read) {
              conversation.unread = Math.max(0, (conversation.unread || 0) - 1);
            }
            conversationStore.put(conversation);
          };
        };
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function cachePrivateDatabaseMessage(row, profile) {
  const outgoing = row.sender_id === profile.id;
  const peer = outgoing ? row.recipient : row.sender;
  if (!peer?.id || !peer.username) {
    throw new Error('Unable to resolve the other participant for this private message.');
  }
  const message = {
    message_id: row.message_id,
    conversation_id: privateConversationId(profile.id, peer.id),
    sender_id: row.sender_id,
    recipient_id: row.recipient_id,
    recipient_username: peer.display_name || peer.username,
    recipient_handle: peer.username,
    recipient_avatar_url: peer.avatar_url || null,
    content: row.content,
    reply_to_message_id: row.reply_to_message_id || null,
    created_at: row.created_at,
    edited_at: row.edited_at,
    deleted: row.is_deleted,
    direction: outgoing ? 'outgoing' : 'incoming',
    status: row.read_at ? 'read' : (outgoing ? 'sent' : 'delivered'),
    read: outgoing || Boolean(row.read_at)
  };
  await savePrivateMessage(message);
  return message;
}

export async function syncPrivateMessages(profile) {
  const pendingSync = privateMessageSyncs.get(profile.id);
  if (pendingSync) return pendingSync;

  const sync = (async () => {
    const pageSize = 500;
    let offset = 0;
    while (true) {
      const messageColumns = [
        'message_id, sender_id, recipient_id, content, created_at, edited_at, is_deleted, read_at',
        ...(privateReplyColumnAvailable ? ['reply_to_message_id'] : []),
        'sender:profiles!private_messages_sender_id_fkey(id, username, display_name, avatar_url)',
        'recipient:profiles!private_messages_recipient_id_fkey(id, username, display_name, avatar_url)'
      ].join(', ');
      const { data, error } = await supabase
        .from('private_messages')
        .select(messageColumns)
        .or(`sender_id.eq.${profile.id},recipient_id.eq.${profile.id}`)
        .order('created_at', { ascending: true })
        .order('message_id', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error && privateReplyColumnAvailable && isReplyColumnUnavailable(error)) {
        privateReplyColumnAvailable = false;
        continue;
      }
      if (error) throw error;
      for (const row of data || []) await cachePrivateDatabaseMessage(row, profile);
      if (!data || data.length < pageSize) return;
      offset += pageSize;
    }
  })();
  privateMessageSyncs.set(profile.id, sync);
  try {
    await sync;
  } finally {
    if (privateMessageSyncs.get(profile.id) === sync) privateMessageSyncs.delete(profile.id);
  }
}

export async function getPrivateConversations() {
  const db = await openDatabase();
  const conversations = await new Promise((resolve, reject) => {
    const request = transaction(db, ['conversations'], 'readonly').objectStore('conversations').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return conversations.sort((a, b) => new Date(b.last_message_at || 0) - new Date(a.last_message_at || 0));
}

export async function getPrivateMessages(conversationId) {
  const db = await openDatabase();
  const messages = await new Promise((resolve, reject) => {
    const index = transaction(db, ['messages'], 'readonly').objectStore('messages').index('conversation_id');
    const request = index.getAll(conversationId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
}

export async function updatePrivateMessageStatus(messageId, status) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = transaction(db, ['messages'], 'readwrite');
    const store = tx.objectStore('messages');
    store.get(messageId).onsuccess = (event) => {
      const message = event.target.result;
      if (message) {
        message.status = status;
        store.put(message);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function updatePrivateMessage(messageId, updates) {
  const editedAt = new Date().toISOString();
  const persistedUpdates = { edited_at: editedAt };
  if (Object.hasOwn(updates, 'content')) persistedUpdates.content = updates.content;
  if (Object.hasOwn(updates, 'deleted')) persistedUpdates.is_deleted = updates.deleted;
  const { error } = await supabase
    .from('private_messages')
    .update(persistedUpdates)
    .eq('message_id', messageId);
  if (error) throw error;

  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = transaction(db, ['messages'], 'readwrite');
    const store = tx.objectStore('messages');
    store.get(messageId).onsuccess = (event) => {
      const message = event.target.result;
      if (message) store.put({ ...message, ...updates, edited_at: editedAt });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deletePrivateMessage(messageId) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = transaction(db, ['messages', 'hiddenMessages'], 'readwrite');
    tx.objectStore('hiddenMessages').put({ message_id: messageId });
    tx.objectStore('messages').delete(messageId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function markPrivateConversationRead(conversationId, senderId) {
  const { error } = await supabase.rpc('mark_private_conversation_read', {
    p_sender_id: senderId
  });
  if (error) throw error;

  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = transaction(db, ['conversations', 'messages'], 'readwrite');
    const conversations = tx.objectStore('conversations');
    conversations.get(conversationId).onsuccess = (event) => {
      const conversation = event.target.result;
      if (conversation) {
        conversation.unread = 0;
        conversations.put(conversation);
      }
    };
    const messages = tx.objectStore('messages');
    const index = messages.index('conversation_id');
    index.openCursor(conversationId).onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        if (cursor.value.direction === 'incoming') {
          cursor.value.read = true;
          cursor.value.status = 'read';
          cursor.update(cursor.value);
        }
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deletePrivateConversation(conversationId) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = transaction(db, ['conversations', 'messages', 'hiddenMessages'], 'readwrite');
    tx.objectStore('conversations').delete(conversationId);
    const index = tx.objectStore('messages').index('conversation_id');
    const hiddenMessages = tx.objectStore('hiddenMessages');
    index.openCursor(conversationId).onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        hiddenMessages.put({ message_id: cursor.value.message_id });
        cursor.delete();
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export function privateConversationId(profileId, recipientId) {
  return [profileId, recipientId].sort().join(':');
}
