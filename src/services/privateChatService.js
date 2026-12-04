const DB_NAME = 'voidchat-private';
const DB_VERSION = 1;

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
  await new Promise((resolve, reject) => {
    const tx = transaction(db, ['messages', 'conversations'], 'readwrite');
    const messagesStore = tx.objectStore('messages');
    messagesStore.get(message.message_id).onsuccess = (event) => {
      const existingMessage = event.target.result;
      if (existingMessage) {
        messagesStore.put({ ...existingMessage, ...message });
        return;
      }
      messagesStore.put(message);
      const conversationStore = tx.objectStore('conversations');
      conversationStore.get(message.conversation_id).onsuccess = (event) => {
        const existing = event.target.result;
        const conversation = existing || {
          conversation_id: message.conversation_id,
          recipient_id: message.recipient_id,
          recipient_username: message.recipient_username,
          recipient_avatar_url: message.recipient_avatar_url || null
        };
        conversation.last_message = message.content;
        conversation.last_message_at = message.created_at;
        conversation.unread = message.direction === 'incoming' ? (message.read ? (conversation.unread || 0) : (conversation.unread || 0) + 1) : (conversation.unread || 0);
        conversationStore.put(conversation);
      };
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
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
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = transaction(db, ['messages'], 'readwrite');
    const store = tx.objectStore('messages');
    store.get(messageId).onsuccess = (event) => {
      const message = event.target.result;
      if (message) store.put({ ...message, ...updates, edited_at: new Date().toISOString() });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deletePrivateMessage(messageId) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = transaction(db, ['messages'], 'readwrite');
    tx.objectStore('messages').delete(messageId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function markPrivateConversationRead(conversationId) {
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
    const tx = transaction(db, ['conversations', 'messages'], 'readwrite');
    tx.objectStore('conversations').delete(conversationId);
    const index = tx.objectStore('messages').index('conversation_id');
    index.openCursor(conversationId).onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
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
