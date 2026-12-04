import { createRoom, joinRoom, getMyRooms, getRoomMembers, loadRoomMessages, sendRoomMessage, subscribeToRoomMessages } from '../services/roomService.js';
import { formatMessageTime } from '../utils/formatDate.js';
import { supabase } from '../lib/supabaseClient.js';

export async function RoomsPage({ profile }) {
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
      grid.innerHTML = rooms.map((room) => `
        <button class="room-card" data-room-id="${room.id}">
          <div class="room-card-icon">#</div><div><h2>${escapeHtml(room.room_name)}</h2><p>${room.member_count} member${room.member_count === 1 ? '' : 's'}</p></div>
        </button>`).join('');
      grid.querySelectorAll('.room-card').forEach((card) => card.addEventListener('click', () => openRoom(rooms.find((room) => room.id === card.dataset.roomId))));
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
      await refresh();
      openRoom(room);
    });
  });

  root.querySelector('[data-action="join"]').addEventListener('click', () => {
    showModal('Join room', '<label>Room ID<input name="room_code" maxlength="64" autocomplete="off" /></label>', 'Join', async (form) => {
      const room = await joinRoom(form.room_code.value);
      await refresh();
      openRoom(room);
    });
  });

  async function openRoom(room) {
    root.replaceWith(await RoomChatPage({ profile, room }));
  }

  await refresh();
  return root;
}

async function RoomChatPage({ profile, room }) {
  const root = document.createElement('section');
  root.className = 'room-chat-page';
  const members = await getRoomMembers(room.id);
  root.innerHTML = `
    <header class="room-chat-header"><button class="room-back">←</button><button class="room-info-button"><div><h1>${escapeHtml(room.room_name)}</h1><p>${members.length} member${members.length === 1 ? '' : 's'}</p></div></button></header>
    <div class="room-message-scroll"><div class="room-messages"></div></div>
    <form class="room-composer"><textarea name="content" maxlength="2000" rows="1" placeholder="Message room"></textarea><button type="submit">Send</button></form>`;

  const messagesEl = root.querySelector('.room-messages');
  const scroll = root.querySelector('.room-message-scroll');
  const form = root.querySelector('.room-composer');
  const ids = new Set();

  function renderMessage(message) {
    if (ids.has(message.id)) return;
    ids.add(message.id);
    const article = document.createElement('article');
    article.className = `room-message${message.sender_id === profile.id ? ' own' : ''}`;
    article.innerHTML = `<strong>${escapeHtml(message.display_name || message.username || 'Unknown')}</strong><p>${escapeHtml(message.is_deleted ? 'Message deleted.' : message.content)}</p><time>${formatMessageTime(message.created_at)}</time>`;
    messagesEl.appendChild(article);
  }

  const history = await loadRoomMessages(room.id);
  history.forEach(renderMessage);
  scroll.scrollTop = scroll.scrollHeight;

  const realtime = subscribeToRoomMessages(room.id, async (payload) => {
    const { data } = await supabase.from('room_messages').select('id, room_id, sender_id, content, created_at, is_deleted, profiles(username, display_name, avatar_url)').eq('id', payload.new.id).maybeSingle();
    if (data) renderMessage({ ...data, username:data.profiles?.username, display_name:data.profiles?.display_name, avatar_url:data.profiles?.avatar_url });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const content = form.content.value.trim();
    if (!content) return;
    try { await sendRoomMessage(room.id, content); form.reset(); }
    catch (error) { window.alert(error.message || 'Unable to send message.'); }
  });

  root.querySelector('.room-back').addEventListener('click', async () => {
    const roomsPage = await RoomsPage({ profile });
    root.dispatchEvent(new CustomEvent('voidchat-room-back', { bubbles:true, detail:{ page: roomsPage } }));
    root.replaceWith(roomsPage);
  });
  root.querySelector('.room-info-button').addEventListener('click', () => {
    const owner = members.find((member) => member.id === room.owner_id);
    const backdrop = document.createElement('div');
    backdrop.className = 'room-modal-backdrop';
    backdrop.innerHTML = `<section class="room-modal room-info-modal"><header><h2>${escapeHtml(room.room_name)}</h2><button class="room-modal-close">×</button></header><dl><dt>Room ID</dt><dd><code>${escapeHtml(room.room_code)}</code></dd><dt>Creator</dt><dd>${escapeHtml(owner?.display_name || owner?.username || 'Unknown')}</dd><dt>Members</dt><dd>${members.length}</dd><dt>Created</dt><dd>${new Date(room.created_at).toLocaleString()}</dd></dl><button class="primary-button copy-room-code">Copy Room ID</button></section>`;
    backdrop.querySelector('.room-modal-close').addEventListener('click', () => backdrop.remove());
    backdrop.querySelector('.copy-room-code').addEventListener('click', async () => { await navigator.clipboard.writeText(room.room_code); backdrop.querySelector('.copy-room-code').textContent = 'Copied'; });
    document.body.appendChild(backdrop);
  });

  root.cleanup = async () => supabase.removeChannel(realtime);
  return root;
}

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = String(value);
  return element.innerHTML;
}
