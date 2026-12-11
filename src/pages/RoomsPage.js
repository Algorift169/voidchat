import { createRoom, joinRoom, getMyRooms, getRoomMembers, leaveRoom, deleteRoom, updateRoomProfile, uploadRoomAvatar } from '../services/roomService.js';
import { getRoomMessages, syncRoomMessages, saveRoomMessage, deleteRoomMessages, deleteRoomMessage, updateRoomMessage } from '../services/roomChatStorageService.js';
import { roomBroadcastChannel, sendRoomBroadcast } from '../services/roomRealtimeService.js';
import { formatMessageTime } from '../utils/formatDate.js';
import { positionFloatingMenu } from '../utils/floatingMenu.js';
import { createMessageReactions } from '../components/MessageReactions.js';
import { subscribeToMessageReactions } from '../services/messageReactionService.js';
import { supabase } from '../lib/supabaseClient.js';
import { attachComposerEmojiPicker } from '../components/ComposerEmojiPicker.js';
import { createMessageReplyQuote, createReplyComposer, replyContent } from '../components/MessageReplies.js';

export async function RoomsPage({ profile, unreadCounts = {} }) {
  let latestUnreadCounts = { ...unreadCounts };
  const root = document.createElement('section');
  root.className = 'rooms-page';
  root.innerHTML = `
    <header class="section-header"><div><h1>Rooms</h1><p>Create or join a private group.</p></div><div class="room-actions"><button class="secondary-button" data-action="join">Join Room</button><button class="primary-button" data-action="create">Create Room</button></div></header>
    <div class="rooms-grid"><div class="loading-state">Loading rooms…</div></div>`;

  const grid = root.querySelector('.rooms-grid');

  async function refresh() {
    try {
      const rooms = await getMyRooms(profile.id);
      if (!rooms.length) {
        grid.innerHTML = '<div class="empty-state"><h2>No rooms yet</h2><p>Create a room or join one with a Room ID.</p></div>';
        return;
      }
      grid.innerHTML = rooms.map((room) => {
        const unread = latestUnreadCounts[room.id] || 0;
        return `
        <article class="room-card" data-room-id="${room.id}">
          <button class="room-card-open"><div class="room-card-icon">${room.room_avatar_url ? `<img src="${escapeHtml(room.room_avatar_url)}" alt="" />` : '#'}</div><div><h2>${escapeHtml(room.room_name)}</h2><p>${room.member_count} member${room.member_count === 1 ? '' : 's'}</p></div><b class="room-unread-badge" ${unread > 0 ? '' : 'hidden'}>${unread > 99 ? '99+' : unread}</b></button>
          <button class="room-card-menu" aria-label="Room menu" title="Room menu">⋯</button>
        </article>`;
      }).join('');
      grid.querySelectorAll('.room-card-open').forEach((button) => button.addEventListener('click', () => openRoom(rooms.find((room) => room.id === button.closest('.room-card').dataset.roomId))));
      grid.querySelectorAll('.room-card-menu').forEach((button) => button.addEventListener('click', (event) => {
        event.stopPropagation();
        const card = button.closest('.room-card');
        const room = rooms.find((item) => item.id === card.dataset.roomId);
        openRoomMenu(room, button);
      }));
    } catch (error) {
      grid.innerHTML = `<div class="error-state">${escapeHtml(error.message || 'Unable to load rooms.')}</div>`;
    }
  }

  function showModal(title, fields, submitLabel, onSubmit) {
    const backdrop = document.createElement('div');
    backdrop.className = 'room-modal-backdrop';
    backdrop.innerHTML = `<section class="room-modal" role="dialog" aria-modal="true"><header><h2>${title}</h2><button class="room-modal-close" aria-label="Close">×</button></header><form>${fields}<p class="room-modal-message"></p><div class="room-modal-actions"><button type="button" class="room-modal-cancel">Cancel</button><button type="submit" class="primary-button">${submitLabel}</button></div></form></section>`;
    const close = () => backdrop.remove();
    backdrop.querySelector('.room-modal-close').addEventListener('click', close);
    backdrop.querySelector('.room-modal-cancel').addEventListener('click', close);
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(); });
    backdrop.querySelector('form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const message = backdrop.querySelector('.room-modal-message');
      message.textContent = '';
      try { await onSubmit(form); close(); } catch (error) { message.textContent = error.message || 'Something went wrong.'; }
    });
    document.body.appendChild(backdrop);
  }

  root.querySelector('[data-action="create"]').addEventListener('click', () => {
    showModal('Create room', '<label>Room name<input name="room_name" maxlength="60" autofocus /></label>', 'Create', async (form) => {
      const room = await createRoom(form.room_name.value);
      window.dispatchEvent(new CustomEvent('voidchat-rooms-changed'));
      await refresh();
      openRoom(room);
    });
  });

  root.querySelector('[data-action="join"]').addEventListener('click', () => {
    showModal('Join room', '<label>Room ID<input name="room_code" maxlength="64" autocomplete="off" /></label>', 'Join', async (form) => {
      const room = await joinRoom(form.room_code.value);
      await saveRoomMessage({ message_id:crypto.randomUUID(), room_id:room.id, sender_id:profile.id, type:'notice', content:`@${profile.username} joined the room`, created_at:new Date().toISOString() });
      window.dispatchEvent(new CustomEvent('voidchat-rooms-changed'));
      await refresh();
      openRoom(room);
    });
  });

  function openRoomMenu(room, trigger) {
    document.querySelector('.chat-context-menu')?.remove();
    const menu = document.createElement('div');
    menu.className = 'chat-context-menu';
    menu.innerHTML = `<button data-action="open">Open room</button><button data-action="leave">Leave room</button>${room.owner_id === profile.id ? '<button data-action="delete">Delete room</button>' : ''}`;
    positionFloatingMenu(menu, trigger);
    menu.querySelector('[data-action="open"]').addEventListener('click', () => { menu.remove(); openRoom(room); });
    menu.querySelector('[data-action="leave"]')?.addEventListener('click', async () => {
      if (!confirm('Leave this room?')) return;
      try { await leaveRoom(room.id); await saveRoomMessage({ message_id:crypto.randomUUID(), room_id:room.id, sender_id:profile.id, type:'notice', content:`@${profile.username} left the room`, created_at:new Date().toISOString() }); menu.remove(); await deleteRoomMessages(room.id); window.dispatchEvent(new CustomEvent('voidchat-rooms-changed')); await refresh(); } catch (error) { alert(error.message || 'Unable to leave room.'); }
    });
    menu.querySelector('[data-action="delete"]')?.addEventListener('click', async () => {
      if (!confirm('Delete this room and remove membership for all users?')) return;
      try { await deleteRoom(room.id); menu.remove(); await deleteRoomMessages(room.id); window.dispatchEvent(new CustomEvent('voidchat-rooms-changed')); await refresh(); } catch (error) { alert(error.message || 'Unable to delete room.'); }
    });
  }

  async function openRoom(room) {
    try {
      const roomChat = await RoomChatPage({ profile, room });
      root.dispatchEvent(new CustomEvent('voidchat-room-open', { bubbles: true, detail: { page: roomChat, cleanup: roomChat.cleanup, roomId: room.id } }));
      root.replaceWith(roomChat);
    } catch (error) {
      const message = document.createElement('p');
      message.className = 'error-state';
      message.textContent = error.message || 'Unable to open room.';
      grid.prepend(message);
    }
  }

  const handleRoomUnread = (event) => {
    latestUnreadCounts = event.detail.counts || {};
    grid.querySelectorAll('.room-card').forEach((card) => {
      const badge = card.querySelector('.room-unread-badge');
      if (!badge) return;
      const count = latestUnreadCounts[card.dataset.roomId] || 0;
      badge.hidden = count <= 0;
      badge.textContent = count > 99 ? '99+' : String(count);
    });
  };
  window.addEventListener('voidchat-room-unread', handleRoomUnread);
  root.cleanup = async () => {
    window.removeEventListener('voidchat-room-unread', handleRoomUnread);
  };

  await refresh();
  return root;
}

async function RoomChatPage({ profile, room }) {
  const root = document.createElement('section');
  root.className = 'room-chat-page';
  let members = [];
  let loadError = '';
  try {
    members = await getRoomMembers(room.id);
  } catch (error) {
    loadError = error.message || 'Unable to load room members.';
  }
  root.innerHTML = `
    <header class="room-chat-header"><button class="room-back" aria-label="Back">←</button><button class="room-info-button"><div class="room-header-avatar">${room.room_avatar_url ? `<img src="${escapeHtml(room.room_avatar_url)}" alt="" />` : '#'}</div><div><h1>${escapeHtml(room.room_name)}</h1><p>${members.length} member${members.length === 1 ? '' : 's'}</p></div></button><button class="room-chat-menu" aria-label="Room menu">⋯</button></header>
    <p class="room-chat-status" role="status">${escapeHtml(loadError)}</p>
    <div class="room-message-scroll"><div class="room-messages"></div></div>
    <form class="room-composer"><button class="emoji-trigger" type="button" aria-label="Insert emoji" aria-expanded="false" title="Insert emoji">☺</button><textarea name="content" maxlength="2000" rows="1" placeholder="Message room"></textarea><button type="submit">Send</button></form>`;

  const messagesEl = root.querySelector('.room-messages');
  const scroll = root.querySelector('.room-message-scroll');
  const form = root.querySelector('.room-composer');
  const replyComposer = createReplyComposer(form);
  attachComposerEmojiPicker(form.querySelector('.emoji-trigger'), form.content);
  const statusMessage = root.querySelector('.room-chat-status');
  const ids = new Set();
  let reactionControllers = new Map();
  let reactionChannel = null;
  let messageCache = new Map();

  function renderMessage(message) {
    const id = message.message_id || message.id;
    if (ids.has(id)) return;
    ids.add(id);
    const article = document.createElement('article');
    article.className = `room-message${message.sender_id === profile.id ? ' own' : ''}`;
    article.dataset.messageId = id;
    article.innerHTML = `${message.type === 'notice' ? `<p class="room-notice">${escapeHtml(message.content)}</p>` : `<div class="room-message-reply-slot"></div><strong>${escapeHtml(message.sender_username || message.display_name || message.username || 'Unknown')}</strong><p>${escapeHtml(message.deleted ? 'Unsent message' : message.content)}${message.edited_at ? ' <small>(edited)</small>' : ''}</p><time>${formatMessageTime(message.created_at)}</time><button class="room-message-menu" aria-label="Message actions">⋯</button>`}`;
    if (message.type !== 'notice' && message.reply_to_message_id) {
      const parent = messageCache.get(message.reply_to_message_id);
      article.querySelector('.room-message-reply-slot').append(createMessageReplyQuote({
        messageId: message.reply_to_message_id,
        authorName: parent?.sender_username || parent?.display_name || parent?.username,
        content: parent ? replyContent(parent) : '',
        unavailable: !parent,
        onClick: () => jumpToMessage(message.reply_to_message_id)
      }));
    }
    if (message.type !== 'notice' && !message.deleted) {
      const reactions = createMessageReactions({
        type: 'room',
        message,
        profile,
        onError: (error) => { statusMessage.textContent = error.message || 'Unable to update reaction.'; }
      });
      reactionControllers.set(id, reactions);
      article.append(reactions.element);
      reactions.refresh().catch((error) => { statusMessage.textContent = error.message || 'Unable to load room message reactions.'; });
    }
    article.querySelector('.room-message-menu')?.addEventListener('click', (event) => openRoomMessageMenu(message, event.currentTarget));
    messagesEl.appendChild(article);
  }

  let history = [];
  try {
    history = await syncRoomMessages(room.id);
    if (!history.length && profile.id === room.owner_id) {
      const notice = { message_id:crypto.randomUUID(), room_id:room.id, sender_id:room.owner_id, type:'notice', content:`@${profile.username} created the room`, created_at:new Date().toISOString() };
      await saveRoomMessage(notice);
      history.push(notice);
    }
  } catch (error) {
    statusMessage.textContent = error.message || 'Unable to load local room history.';
  }
  messageCache = new Map(history.map((message) => [message.message_id || message.id, message]));
  history.forEach(renderMessage);
  scroll.scrollTop = scroll.scrollHeight;

  function openRoomMessageMenu(message, trigger) {
    document.querySelector('.chat-context-menu')?.remove();
    const menu = document.createElement('div');
    menu.className = 'chat-context-menu';
    menu.innerHTML = `<button data-action="reply">Reply</button><button data-action="copy">Copy text</button>${message.sender_id === profile.id && !message.deleted ? '<button data-action="edit">Edit</button><button data-action="unsend">Unsend</button>' : ''}<button data-action="delete">Delete locally</button>`;
    positionFloatingMenu(menu, trigger);
    menu.querySelector('[data-action="reply"]').addEventListener('click', () => {
      replyComposer.set(message, message.sender_username || message.display_name || message.username || 'Unknown');
      form.content.focus();
      menu.remove();
    });
    menu.querySelector('[data-action="copy"]').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(message.content);
        menu.remove();
      } catch (error) {
        statusMessage.textContent = error.message || 'Unable to copy message.';
      }
    });
    menu.querySelector('[data-action="edit"]')?.addEventListener('click', async () => {
      const edited = prompt('Edit message', message.content);
      if (edited?.trim()) {
        await updateRoomMessage(message.message_id, { content:edited.trim() });
        await refreshLocalMessages();
      }
      menu.remove();
    });
    menu.querySelector('[data-action="unsend"]')?.addEventListener('click', async () => {
      if (!confirm('Unsend this message?')) return;
      await updateRoomMessage(message.message_id, { deleted:true, content:'' });
      await refreshLocalMessages();
      menu.remove();
    });
    menu.querySelector('[data-action="delete"]').addEventListener('click', async () => {
      if (!confirm('Delete this message locally?')) return;
      await deleteRoomMessage(message.message_id);
      await refreshLocalMessages();
      menu.remove();
    });
  }

  async function refreshLocalMessages() {
    messagesEl.innerHTML = '';
    ids.clear();
    reactionControllers = new Map();
    const messages = await getRoomMessages(room.id);
    messageCache = new Map(messages.map((message) => [message.message_id || message.id, message]));
    messages.forEach(renderMessage);
    scroll.scrollTop = scroll.scrollHeight;
  }

  function jumpToMessage(messageId) {
    const target = messagesEl.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target?.classList.add('message-highlight');
    window.setTimeout(() => target?.classList.remove('message-highlight'), 1400);
  }

  const realtimeConnection = roomBroadcastChannel(profile, room.id, async () => {});
  const { ready } = realtimeConnection;
  ready.catch((error) => {
    statusMessage.textContent = error.message || 'Realtime connection failed.';
  });
  subscribeToMessageReactions('room', profile, async (messageId) => {
    await reactionControllers.get(messageId)?.refresh();
  }, room.id).then((channel) => { reactionChannel = channel; }).catch((error) => {
    console.error('Unable to subscribe to room message reactions.', error);
    statusMessage.textContent = error.message || 'Unable to load reaction updates.';
  });
  const handleRoomMessage = (event) => {
    if (event.detail.roomId === room.id) {
      refreshLocalMessages();
    }
  };
  window.addEventListener('voidchat-room-message', handleRoomMessage);

  form.content.addEventListener('input', () => {
    form.content.style.height = 'auto';
    form.content.style.height = `${Math.min(form.content.scrollHeight, 120)}px`;
  });

  form.content.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const content = form.content.value.trim();
    if (!content) return;
    try {
      await ready;
      await sendRoomBroadcast(profile, room.id, content, replyComposer.messageId);
      form.reset();
      replyComposer.clear();
      form.content.style.height = 'auto';
      statusMessage.textContent = '';
      await getRoomMessages(room.id).then((messages) => messages.forEach(renderMessage));
    } catch (error) {
      statusMessage.textContent = error.message || 'Unable to send message.';
    }
  });

  async function returnToRooms() {
    window.removeEventListener('voidchat-room-message', handleRoomMessage);
    await realtimeConnection.release();
    if (reactionChannel) await supabase.removeChannel(reactionChannel);
    const roomsPage = await RoomsPage({ profile });
    root.dispatchEvent(new CustomEvent('voidchat-room-back', { bubbles: true, detail: { page: roomsPage, cleanup: roomsPage.cleanup || null } }));
    root.replaceWith(roomsPage);
  }

  root.querySelector('.room-chat-menu').addEventListener('click', (event) => {
    document.querySelector('.chat-context-menu')?.remove();
    const menu = document.createElement('div');
    menu.className = 'chat-context-menu';
    menu.innerHTML = `<button data-action="profile">Room profile</button><button data-action="delete-chat">Delete local chat</button><button data-action="leave">Leave room</button>${room.owner_id === profile.id ? '<button data-action="delete-room">Delete room</button>' : ''}`;
    positionFloatingMenu(menu, event.currentTarget);
    menu.querySelector('[data-action="profile"]').addEventListener('click', () => { menu.remove(); root.querySelector('.room-info-button').click(); });
    menu.querySelector('[data-action="delete-chat"]').addEventListener('click', async () => { if (confirm('Delete this room chat from this device?')) { await deleteRoomMessages(room.id); await refreshLocalMessages(); menu.remove(); } });
    menu.querySelector('[data-action="delete-room"]')?.addEventListener('click', async () => {
      if (!confirm('Delete this room for all users?')) return;
      try {
        await deleteRoom(room.id);
        await deleteRoomMessages(room.id);
        window.dispatchEvent(new CustomEvent('voidchat-rooms-changed'));
        menu.remove();
        await returnToRooms();
      } catch (error) {
        statusMessage.textContent = error.message || 'Unable to delete room.';
      }
    });
    menu.querySelector('[data-action="leave"]')?.addEventListener('click', async () => {
      if (!confirm('Leave this room?')) return;
      try {
        await leaveRoom(room.id);
        await deleteRoomMessages(room.id);
        window.dispatchEvent(new CustomEvent('voidchat-rooms-changed'));
        menu.remove();
        await returnToRooms();
      } catch (error) {
        statusMessage.textContent = error.message || 'Unable to leave room.';
      }
    });
  });

  root.querySelector('.room-back').addEventListener('click', returnToRooms);
  root.querySelector('.room-info-button').addEventListener('click', () => {
    const owner = members.find((member) => member.id === room.owner_id);
    const backdrop = document.createElement('div');
    backdrop.className = 'room-modal-backdrop';
    backdrop.innerHTML = `<section class="room-modal room-info-modal"><header><h2>${escapeHtml(room.room_name)}</h2><button class="room-modal-close">×</button></header><div class="room-profile-editor"><div class="room-profile-avatar">${room.room_avatar_url ? `<img src="${escapeHtml(room.room_avatar_url)}" alt="" />` : '#'}</div>${room.owner_id === profile.id ? '<label class="room-avatar-upload">Change room picture<input name="room_avatar" type="file" accept="image/jpeg,image/png,image/webp,image/gif" /></label>' : ''}</div><dl><dt>Room ID</dt><dd><code>${escapeHtml(room.room_code)}</code></dd><dt>Creator</dt><dd>${escapeHtml(owner?.display_name || owner?.username || 'Unknown')}</dd><dt>Members</dt><dd>${members.length}</dd><dt>Created</dt><dd>${new Date(room.created_at).toLocaleString()}</dd></dl><button class="primary-button copy-room-code">Copy Room ID</button></section>`;
    backdrop.querySelector('.room-modal-close').addEventListener('click', () => backdrop.remove());
    backdrop.querySelector('.copy-room-code').addEventListener('click', async () => { await navigator.clipboard.writeText(room.room_code); backdrop.querySelector('.copy-room-code').textContent = 'Copied'; });
    backdrop.querySelector('input[name="room_avatar"]')?.addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try { const url = await uploadRoomAvatar(room.id, file); const updated = await updateRoomProfile(room.id, { room_avatar_url:url }); Object.assign(room, updated); backdrop.querySelector('.room-profile-avatar').innerHTML = `<img src="${escapeHtml(url)}" alt="" />`; } catch (error) { alert(error.message || 'Unable to update room picture.'); }
    });
    document.body.appendChild(backdrop);
  });

  root.cleanup = async () => {
    window.removeEventListener('voidchat-room-message', handleRoomMessage);
    await realtimeConnection.release();
    if (reactionChannel) await supabase.removeChannel(reactionChannel);
  };
  return root;
}

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = String(value);
  return element.innerHTML;
}
