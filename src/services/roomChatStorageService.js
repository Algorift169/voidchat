import { supabase } from '../lib/supabaseClient.js';
import { isReplyColumnUnavailable } from './replySchemaSupport.js';

const DB_NAME = 'voidchat-rooms';
const DB_VERSION = 2;
let roomReplyColumnAvailable = true;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('messages')) {
        const store = db.createObjectStore('messages', { keyPath: 'message_id' });
        store.createIndex('room_id', 'room_id', { unique: false });
        store.createIndex('created_at', 'created_at', { unique: false });
      }
      if (!db.objectStoreNames.contains('hiddenMessages')) {
        db.createObjectStore('hiddenMessages', { keyPath: 'message_id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveRoomMessage(message) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['messages', 'hiddenMessages'], 'readwrite');
    const request = tx.objectStore('hiddenMessages').get(message.message_id);
    request.onsuccess = () => {
      if (!request.result) tx.objectStore('messages').put(normalizeRoomMessage(message));
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export function normalizeRoomMessage(message) {
  return {
    ...message,
    message_id: message.message_id || message.id,
    deleted: message.deleted ?? message.is_deleted ?? false,
    sender_username: message.sender_username || message.sender?.display_name || message.sender?.username || 'Unknown'
  };
}

export async function syncRoomMessages(roomId) {
  const pageSize = 500;
  let offset = 0;
  while (true) {
    const messageColumns = [
      'message_id, room_id, sender_id, content, created_at, edited_at, is_deleted',
      ...(roomReplyColumnAvailable ? ['reply_to_message_id'] : []),
      'sender:profiles!room_messages_sender_id_fkey(username, display_name)'
    ].join(', ');
    const { data, error } = await supabase
      .from('room_messages')
      .select(messageColumns)
      .eq('room_id', roomId)
      .order('created_at', { ascending: true })
      .order('message_id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error && roomReplyColumnAvailable && isReplyColumnUnavailable(error)) {
      roomReplyColumnAvailable = false;
      continue;
    }
    if (error) throw error;
    for (const row of data || []) await saveRoomMessage(normalizeRoomMessage(row));
    if (!data || data.length < pageSize) return getRoomMessages(roomId);
    offset += pageSize;
  }
}

export async function getRoomMessages(roomId) {
  const db = await openDatabase();
  const messages = await new Promise((resolve, reject) => {
    const tx = db.transaction('messages', 'readonly');
    const request = tx.objectStore('messages').index('room_id').getAll(roomId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
}

export async function updateRoomMessage(messageId, updates) {
  const editedAt = new Date().toISOString();
  const persistedUpdates = { edited_at: editedAt };
  if (Object.hasOwn(updates, 'content')) persistedUpdates.content = updates.content;
  if (Object.hasOwn(updates, 'deleted')) persistedUpdates.is_deleted = updates.deleted;
  const { error } = await supabase
    .from('room_messages')
    .update(persistedUpdates)
    .eq('message_id', messageId);
  if (error) throw error;

  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('messages', 'readwrite');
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

export async function deleteRoomMessage(messageId) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['messages', 'hiddenMessages'], 'readwrite');
    tx.objectStore('hiddenMessages').put({ message_id: messageId });
    tx.objectStore('messages').delete(messageId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deleteRoomMessages(roomId) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['messages', 'hiddenMessages'], 'readwrite');
    const messagesStore = tx.objectStore('messages');
    const hiddenMessagesStore = tx.objectStore('hiddenMessages');
    const index = messagesStore.index('room_id');
    index.openCursor(roomId).onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        hiddenMessagesStore.put({ message_id: cursor.value.message_id });
        cursor.delete();
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
