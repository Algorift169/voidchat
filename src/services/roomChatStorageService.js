const DB_NAME = 'voidchat-rooms';
const DB_VERSION = 1;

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
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveRoomMessage(message) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('messages', 'readwrite');
    tx.objectStore('messages').put(message);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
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

export async function deleteRoomMessages(roomId) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('messages', 'readwrite');
    const index = tx.objectStore('messages').index('room_id');
    index.openCursor(roomId).onsuccess = (event) => {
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
