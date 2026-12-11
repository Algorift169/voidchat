import { loadMessages, loadMessageById, sendMessage, getGlobalRoom, subscribeToMessages } from '../services/chatService.js';
import { reportMessage } from '../services/reportService.js';
import { createPresence } from '../services/presenceService.js';
import { formatMessageTime, formatDay } from '../utils/formatDate.js';
import { supabase } from '../lib/supabaseClient.js';
import { ProfileSettingsModal } from './ProfileSettingsPage.js';
import { PrivateChatPage } from './PrivateChatPage.js';
import { RoomsPage } from './RoomsPage.js';
import { getProfileById } from '../services/profileService.js';
import { privateInboxChannel } from '../services/privateRealtimeService.js';
import { getPrivateConversations, savePrivateMessage, privateConversationId, cachePrivateDatabaseMessage, syncPrivateMessages } from '../services/privateChatService.js';
import { getMyRooms } from '../services/roomService.js';
import { roomBroadcastChannel } from '../services/roomRealtimeService.js';
import { saveRoomMessage } from '../services/roomChatStorageService.js';
import { positionFloatingMenu } from '../utils/floatingMenu.js';
import { showChatToast } from '../utils/toast.js';
import { createMessageReactions } from '../components/MessageReactions.js';
import { subscribeToMessageReactions } from '../services/messageReactionService.js';
import { attachComposerEmojiPicker } from '../components/ComposerEmojiPicker.js';
import { createMessageReplyQuote, createReplyComposer, replyContent } from '../components/MessageReplies.js';
import { createThemeToggle } from '../components/ThemeToggle.js';
import logoUrl from '../styles/logo.png';

export async function ChatPage({ profile: initialProfile, onLogout }) {
  let profile = initialProfile;
  let room = null;
  try {
    room = await getGlobalRoom();
  } catch (_error) {}
  const hasGlobalRoom = Boolean(room);
  const displayRoom = room || { id: null, name: 'Global Chat', description: 'Universal room is currently unavailable.' };

  const root = document.createElement('main');
  root.className = 'chat-shell';
  if (localStorage.getItem('voidchat-sidebar-collapsed') === 'true') root.classList.add('sidebar-collapsed');
  root.innerHTML = `
    <aside class="sidebar">
      <div class="sidebar-brand-row"><div class="brand-lockup"><img src="${logoUrl}" alt="" /><span>VoidChat</span></div><button class="sidebar-toggle" type="button" aria-label="Collapse sidebar" title="Collapse sidebar">‹</button></div>
      <nav class="communication-nav"><button class="section-nav active" data-section="universal" aria-current="page"><span class="room-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 8h14M5 16h14M9 4 7 20m10-16-2 16"/></svg></span><span>Universal Chat</span><b class="nav-unread-badge" hidden>0</b></button><button class="section-nav" data-section="private"><span class="room-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5 8 8 0 0 1-3.4-.8L4 20l1.8-4.1A7.5 7.5 0 1 1 20 11.5Z"/></svg></span><span>Private Chat</span><b class="nav-unread-badge" hidden>0</b></button><button class="section-nav" data-section="rooms"><span class="room-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z"/></svg></span><span>Rooms</span><b class="nav-unread-badge" hidden>0</b></button></nav>
      <div class="online-section"><div class="section-label">Online <span class="online-count">0</span></div><ul class="online-users"></ul></div>
      <div class="current-user"><button class="open-profile" aria-label="Open profile settings" title="Profile settings">${avatarMarkup(profile)}</button><button class="open-profile-details" title="Profile settings"><strong>${escapeHtml(profile.display_name || profile.username)}</strong><span>@${escapeHtml(profile.username)}</span></button><button class="logout-button" aria-label="Log out" title="Log out">↪</button></div>
    </aside>
    <section class="chat-area">
      <header class="chat-header"><div><h1>${displayRoom.name}</h1><p>${displayRoom.description}</p></div><button class="header-count" type="button" aria-label="View online users"><span></span><strong>0 online</strong></button><button class="universal-chat-menu" aria-label="Chat menu">⋯</button></header>
      <div class="message-scroll" aria-live="polite"><button class="load-more" hidden>Load older messages</button><div class="messages"></div></div>
      <form class="composer"><textarea name="content" maxlength="2000" rows="1" placeholder="${hasGlobalRoom ? 'Message Global Chat' : 'Global Chat is unavailable — use Private Chat or Rooms'}" ${hasGlobalRoom ? '' : 'disabled'} aria-label="Message"></textarea><div class="composer-meta"><button class="emoji-trigger" type="button" aria-label="Insert emoji" aria-expanded="false" title="Insert emoji">☺</button><span class="char-count">0 / 2000</span><button class="send-button" type="submit" ${hasGlobalRoom ? '' : 'disabled'} aria-label="Send message">Send</button></div></form>
    </section>`;

  root.querySelector('.sidebar-brand-row').insertBefore(
    createThemeToggle({ compact: true }),
    root.querySelector('.sidebar-toggle')
  );
  const scroll = root.querySelector('.message-scroll');
  const messagesEl = root.querySelector('.messages');
  const loadMore = root.querySelector('.load-more');
  const form = root.querySelector('.composer');
  const textarea = form.content;
  const charCount = root.querySelector('.char-count');
  const sendButton = root.querySelector('.send-button');
  const replyComposer = createReplyComposer(form);
  attachComposerEmojiPicker(root.querySelector('.emoji-trigger'), textarea);
  const ids = new Set();
  const messageCache = new Map();
  const universalReactionControllers = new Map();
  let universalReactionChannel = null;
  let oldestCreatedAt = null;

  function renderMessage(message, prepend = false) {
    if (ids.has(message.id)) return;
    ids.add(message.id);
    messageCache.set(message.id, message);
    const article = document.createElement('article');
    article.className = `message${message.sender_id === profile.id ? ' own' : ''}`;
    article.dataset.id = message.id;
    const initial = (message.display_name || message.username)?.slice(0, 1).toUpperCase() || '?';
    article.innerHTML = `
      <button class="message-avatar user-profile-trigger" type="button" data-user-id="${message.sender_id}" aria-label="Open profile menu">${message.avatar_url ? `<img src="${escapeHtml(message.avatar_url)}" alt="" />` : initial}</button>
      <div class="message-body">
        <div class="message-meta"><strong>${escapeHtml(message.display_name || message.username || 'Unknown')}</strong><time>${formatDay(message.created_at)} · ${formatMessageTime(message.created_at)}</time></div>
        <div class="message-reply-slot"></div>
        <p>${escapeHtml(message.is_deleted ? 'This message was deleted.' : message.content)}</p>
      </div>
      ${message.sender_id !== profile.id && !message.is_deleted ? `<button class="report-button" title="Report message" aria-label="Report message">Report</button>` : ''}<button class="universal-message-menu" aria-label="Message actions">⋯</button>`;
    if (!message.is_deleted) {
      const reactions = createMessageReactions({
        type: 'universal',
        message: { ...message, message_id: message.id },
        profile,
        onError: (error) => showChatToast({ title: 'Reaction failed', body: error.message || 'Unable to update reaction.', badge: '!' })
      });
      universalReactionControllers.set(message.id, reactions);
      article.querySelector('.message-body').append(reactions.element);
      reactions.refresh().catch((error) => showChatToast({ title: 'Reactions unavailable', body: error.message || 'Unable to load message reactions.', badge: '!' }));
    }
    article.querySelector('.report-button')?.addEventListener('click', async () => {
      const reason = window.prompt('Why are you reporting this message?');
      if (!reason?.trim()) return;
      try {
        await reportMessage(message.id, reason.trim());
        window.alert('Report submitted.');
      } catch (error) {
        window.alert(error.message || 'Unable to submit report.');
      }
    });
    article.querySelector('.user-profile-trigger')?.addEventListener('click', (event) => openUserMenu(message, event.currentTarget));
    article.querySelector('.universal-message-menu')?.addEventListener('click', (event) => openUniversalMessageMenu(message, event.currentTarget));
    if (prepend) {
      const createdAt = new Date(message.created_at).getTime();
      const nextMessage = [...messagesEl.children].find((item) => {
        const existing = messageCache.get(item.dataset.id);
        return existing && new Date(existing.created_at).getTime() > createdAt;
      });
      messagesEl.insertBefore(article, nextMessage || null);
    } else {
      messagesEl.appendChild(article);
    }
    if (message.reply_to_message_id) void renderReplyQuote(message, article);
  }

  async function renderReplyQuote(message, article) {
    try {
      const parent = messageCache.get(message.reply_to_message_id)
        || await loadMessageById(message.reply_to_message_id);
      if (!article.isConnected) return;
      if (parent) messageCache.set(parent.id, parent);
      article.querySelector('.message-reply-slot')?.append(createMessageReplyQuote({
        messageId: message.reply_to_message_id,
        authorName: parent?.display_name || parent?.username,
        content: parent ? replyContent(parent) : '',
        unavailable: !parent,
        onClick: () => jumpToMessage(message.reply_to_message_id)
      }));
    } catch (error) {
      showChatToast({ title: 'Reply preview unavailable', body: error.message || 'Unable to load the original message.', badge: '!' });
    }
  }

  async function jumpToMessage(messageId) {
    try {
      let target = messagesEl.querySelector(`[data-id="${CSS.escape(messageId)}"]`);
      if (!target) {
        let message = messageCache.get(messageId);
        if (!message) message = await loadMessageById(messageId);
        if (!message) return;
        renderMessage(message, true);
        target = messagesEl.querySelector(`[data-id="${CSS.escape(messageId)}"]`);
      }
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target?.classList.add('message-highlight');
      window.setTimeout(() => target?.classList.remove('message-highlight'), 1400);
    } catch (error) {
      showChatToast({ title: 'Unable to open original message', body: error.message || 'The message could not be loaded.', badge: '!' });
    }
  }

  async function initialLoad() {
    if (!hasGlobalRoom) {
      messagesEl.innerHTML = '<div class="empty-state"><h2>Global Chat unavailable</h2><p>You can still use Private Chat and Rooms.</p></div>';
      return;
    }
    try {
      messagesEl.replaceChildren();
      ids.clear();
      messageCache.clear();
      universalReactionControllers.clear();
      oldestCreatedAt = null;
      const messages = await loadMessages(room.id);
      messages.forEach(renderMessage);
      if (messages.length) oldestCreatedAt = messages[0].created_at;
      loadMore.hidden = messages.length < 50;
      scroll.scrollTop = scroll.scrollHeight;
    } catch (error) {
      messagesEl.innerHTML = '<div class="empty-state"><h2>Messages unavailable</h2><p>You can still use Private Chat and Rooms.</p></div>';
      loadMore.hidden = true;
    }
  }

  loadMore.addEventListener('click', async () => {
    if (!oldestCreatedAt) return;
    loadMore.disabled = true;
    const older = await loadMessages(room.id, oldestCreatedAt);
    if (older.length) oldestCreatedAt = older[0].created_at;
    older.reverse().forEach((message) => {
      if (!ids.has(message.id)) {
        const oldScrollHeight = scroll.scrollHeight;
        renderMessage(message, true);
        scroll.scrollTop += scroll.scrollHeight - oldScrollHeight;
      }
    });
    loadMore.hidden = older.length < 50;
    loadMore.disabled = false;
  });

  textarea.addEventListener('input', () => {
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
    charCount.textContent = `${textarea.value.length} / 2000`;
  });

  textarea.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const content = textarea.value.trim();
    if (!content) return;
    sendButton.disabled = true;
    sendButton.textContent = 'Sending…';
    try {
      await sendMessage(room.id, content, replyComposer.messageId);
      textarea.value = '';
      replyComposer.clear();
      textarea.style.height = 'auto';
      charCount.textContent = '0 / 2000';
    } catch (error) {
      window.alert(error.message || 'Unable to send message.');
    } finally {
      sendButton.disabled = false;
      sendButton.textContent = 'Send';
    }
  });

  function openUniversalMessageMenu(message, trigger) {
    document.querySelector('.chat-context-menu')?.remove();
    const menu = document.createElement('div');
    menu.className = 'chat-context-menu';
    menu.innerHTML = `<button data-action="reply">Reply</button><button data-action="copy">Copy text</button>${message.sender_id === profile.id && !message.is_deleted ? '<button data-action="edit">Edit</button><button data-action="unsend">Unsend</button>' : ''}`;
    positionFloatingMenu(menu, trigger);
    menu.querySelector('[data-action="reply"]').addEventListener('click', () => {
      replyComposer.set(message, message.display_name || message.username || 'Unknown');
      textarea.focus();
      menu.remove();
    });
    menu.querySelector('[data-action="copy"]').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(message.content);
        menu.remove();
      } catch (error) {
        window.alert(error.message || 'Unable to copy message.');
      }
    });
    menu.querySelector('[data-action="edit"]')?.addEventListener('click', async () => {
      const content = prompt('Edit message', message.content);
      if (content?.trim()) {
        const { error } = await supabase.from('messages').update({ content:content.trim(), edited_at:new Date().toISOString() }).eq('id', message.id).eq('sender_id', profile.id);
        if (error) alert(error.message); else await initialLoad();
      }
      menu.remove();
    });
    menu.querySelector('[data-action="unsend"]')?.addEventListener('click', async () => {
      if (!confirm('Unsend this message?')) return;
      const { error } = await supabase.from('messages').update({ is_deleted:true, content:'This message was deleted.', edited_at:new Date().toISOString() }).eq('id', message.id).eq('sender_id', profile.id);
      if (error) alert(error.message); else await initialLoad();
      menu.remove();
    });
  }

  root.querySelector('.universal-chat-menu').addEventListener('click', (event) => {
    document.querySelector('.chat-context-menu')?.remove();
    const menu = document.createElement('div');
    menu.className = 'chat-context-menu';
    menu.innerHTML = '<button data-action="clear">Clear chat locally</button>';
    positionFloatingMenu(menu, event.currentTarget);
    menu.querySelector('[data-action="clear"]').addEventListener('click', () => { if (confirm('Clear Universal Chat view on this device?')) { messagesEl.innerHTML=''; ids.clear(); } menu.remove(); });
  });

  let universalUnread = 0;
  let privateUnread = 0;
  const roomUnreadCounts = new Map();
  let activeSection = 'universal';
  let activeRoomId = null;

  function setNavBadge(section, count) {
    const badge = root.querySelector(`.section-nav[data-section="${section}"] .nav-unread-badge`);
    if (!badge) return;
    badge.hidden = count <= 0;
    badge.textContent = count > 99 ? '99+' : String(count);
  }

  function updateDocumentTitle() {
    const roomsTotal = [...roomUnreadCounts.values()].reduce((sum, n) => sum + n, 0);
    setNavBadge('universal', universalUnread);
    setNavBadge('private', privateUnread);
    setNavBadge('rooms', roomsTotal);
    const total = universalUnread + privateUnread + roomsTotal;
    document.title = total > 0 ? `(${total}) VoidChat — Talk Without Identity` : 'VoidChat — Talk Without Identity';
  }

  async function initializePrivateUnreadBadge() {
    try {
      const conversations = await getPrivateConversations();
      updatePrivateUnreadBadge(conversations.reduce((total, conversation) => total + (conversation.unread || 0), 0));
    } catch (_error) {}
  }

  function updatePrivateUnreadBadge(count) {
    privateUnread = count;
    updateDocumentTitle();
  }
  const handlePrivateUnread = (event) => {
    updatePrivateUnreadBadge(event.detail.count);
  };
  window.addEventListener('voidchat-private-unread', handlePrivateUnread);

  const chatArea = root.querySelector('.chat-area');
  let activeContent = chatArea;
  let activeSectionCleanup = null;
  let latestOnlineUsers = [];

  const syncSectionContent = (event) => {
    activeContent = event.detail.page;
    activeSectionCleanup = event.detail.cleanup || null;
    activeRoomId = event.detail.roomId || null;
    if (activeRoomId) {
      roomUnreadCounts.set(activeRoomId, 0);
      updateDocumentTitle();
      window.dispatchEvent(new CustomEvent('voidchat-room-unread', { detail: { counts: Object.fromEntries(roomUnreadCounts) } }));
    }
  };
  root.addEventListener('voidchat-room-back', syncSectionContent);
  root.addEventListener('voidchat-room-open', syncSectionContent);

  root.querySelector('.header-count').addEventListener('click', () => {
    document.querySelector('.online-modal-backdrop')?.remove();
    const backdrop = document.createElement('div');
    backdrop.className = 'room-modal-backdrop online-modal-backdrop';
    backdrop.innerHTML = `
      <section class="room-modal online-modal" role="dialog" aria-modal="true" aria-label="Online users">
        <header><h2>Online (${latestOnlineUsers.length})</h2><button class="room-modal-close" aria-label="Close">×</button></header>
        <ul class="online-modal-list">${latestOnlineUsers.length ? latestOnlineUsers.map((user) => `<li><span class="online-dot"></span><span>${escapeHtml(user.username)}</span></li>`).join('') : '<li class="online-modal-empty">No one else online right now.</li>'}</ul>
      </section>`;
    const close = () => backdrop.remove();
    backdrop.querySelector('.room-modal-close').addEventListener('click', close);
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(); });
    document.body.appendChild(backdrop);
  });
  root.querySelectorAll('.section-nav').forEach((button) => button.classList.toggle('active', button.dataset.section === 'universal'));
  root.querySelector('.sidebar-toggle').addEventListener('click', (event) => {
    const collapsed = root.classList.toggle('sidebar-collapsed');
    localStorage.setItem('voidchat-sidebar-collapsed', String(collapsed));
    event.currentTarget.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    event.currentTarget.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  });
  root.querySelectorAll('.section-nav').forEach((button) => button.addEventListener('click', async () => {
    root.querySelectorAll('.section-nav').forEach((item) => item.classList.toggle('active', item === button));
    root.querySelectorAll('.section-nav').forEach((item) => {
      if (item === button) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    if (activeSectionCleanup) await activeSectionCleanup();
    activeSectionCleanup = null;
    activeSection = button.dataset.section;
    activeRoomId = null;

    if (button.dataset.section === 'universal') {
      universalUnread = 0;
      updateDocumentTitle();
      if (activeContent !== chatArea) activeContent.replaceWith(chatArea);
      activeContent = chatArea;
      return;
    }
    if (button.dataset.section === 'rooms') {
      const rooms = await RoomsPage({ profile, unreadCounts: Object.fromEntries(roomUnreadCounts) });
      activeContent.replaceWith(rooms);
      activeContent = rooms;
      activeSectionCleanup = rooms.cleanup || null;
      return;
    }
    const privatePage = await PrivateChatPage({ profile, onUnreadChange: updatePrivateUnreadBadge, onlineUsers: latestOnlineUsers });
    activeContent.replaceWith(privatePage);
    activeContent = privatePage;
    activeSectionCleanup = privatePage.cleanup || null;
  }));

  root.querySelector('.logout-button').addEventListener('click', onLogout);
  const openProfile = () => {
    const modal = ProfileSettingsModal({
      profile,
      onClose: () => modal.remove(),
      onSaved: (saved) => {
        profile = saved;
        const details = root.querySelector('.open-profile-details');
        const avatar = root.querySelector('.open-profile');
        details.innerHTML = `<strong>${escapeHtml(saved.display_name || saved.username)}</strong><span>@${escapeHtml(saved.username)}</span>`;
        avatar.innerHTML = avatarMarkup(saved);
      }
    });
    document.body.appendChild(modal);
  };
  root.querySelector('.open-profile').addEventListener('click', openProfile);

  async function openUserMenu(message, trigger) {
    if (document.querySelector('.user-profile-menu')) document.querySelector('.user-profile-menu').remove();
    let user;
    try {
      user = await getProfileById(message.sender_id);
    } catch (error) {
      showChatToast({ title: 'Profile unavailable', body: error.message || 'Unable to load this profile.', badge: '!' });
      return;
    }
    if (!user) {
      showChatToast({ title: 'Profile unavailable', body: 'This profile could not be found.', badge: '!' });
      return;
    }
    const menu = document.createElement('div');
    menu.className = 'user-profile-menu';
    menu.innerHTML = `
      <section class="user-profile-card">
        <div class="profile-card-avatar">${user.avatar_url ? `<img src="${escapeHtml(user.avatar_url)}" alt="" />` : escapeHtml((user.display_name || user.username).slice(0,1).toUpperCase())}</div>
        <div><strong>${escapeHtml(user.display_name || user.username)}</strong><span>@${escapeHtml(user.username)}</span></div>
        ${user.bio ? `<p>${escapeHtml(user.bio)}</p>` : ''}
        <small>Joined ${new Date(user.created_at || Date.now()).toLocaleDateString()}</small>
      </section>
      <button data-action="view">View Profile</button>
      <button data-action="direct" ${user.id === profile.id ? 'disabled' : ''}>Direct Message</button>`;
    positionFloatingMenu(menu, trigger, { alignRight: false });

    menu.querySelector('[data-action="view"]').addEventListener('click', () => {
      menu.remove();
      openPublicProfile(user, trigger);
    });
    menu.querySelector('[data-action="direct"]').addEventListener('click', async () => {
      menu.remove();
      activeSection = 'private';
      root.querySelectorAll('.section-nav').forEach((item) => item.classList.toggle('active', item.dataset.section === 'private'));
      root.querySelectorAll('.section-nav').forEach((item) => {
        if (item.dataset.section === 'private') item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
      });
      if (activeSectionCleanup) await activeSectionCleanup();
      const privatePage = await PrivateChatPage({ profile, initialRecipient: user, onUnreadChange: updatePrivateUnreadBadge, onlineUsers: latestOnlineUsers });
      activeContent.replaceWith(privatePage);
      activeContent = privatePage;
      activeSectionCleanup = privatePage.cleanup || null;
    });
  }

  root.querySelector('.open-profile-details').addEventListener('click', openProfile);
  initializePrivateUnreadBadge();
  const menuTriggerSelector = '.universal-chat-menu, .universal-message-menu, .room-card-menu, .room-chat-menu, .room-message-menu, .private-chat-menu, .private-message-menu';
  const handleDocumentClick = (event) => {
    if (!event.target.closest('.chat-context-menu') && !event.target.closest(menuTriggerSelector)) {
      document.querySelector('.chat-context-menu')?.remove();
    }
    if (!event.target.closest('.user-profile-menu') && !event.target.closest('.user-profile-trigger')) {
      document.querySelector('.user-profile-menu')?.remove();
    }
  };
  document.addEventListener('click', handleDocumentClick);
  await initialLoad();
  subscribeToMessageReactions('universal', profile, async (messageId) => {
    await universalReactionControllers.get(messageId)?.refresh();
  }).then((channel) => { universalReactionChannel = channel; }).catch((error) => {
    console.error('Unable to subscribe to Universal Chat reactions.', error);
  });

  const realtime = hasGlobalRoom
    ? subscribeToMessages(room.id, async (payload) => {
        if (!payload.new?.id) return;
        const { data } = await supabase.from('chat_history').select('*').eq('id', payload.new.id).maybeSingle();
        if (data) {
          if (payload.eventType === 'UPDATE') {
            messagesEl.querySelector(`[data-id="${CSS.escape(data.id)}"]`)?.remove();
            ids.delete(data.id);
          }
          renderMessage(data);
          if (payload.eventType === 'INSERT') scroll.scrollTop = scroll.scrollHeight;
          if (payload.eventType === 'INSERT' && data.sender_id !== profile.id && (activeSection !== 'universal' || document.hidden)) {
            universalUnread += 1;
            updateDocumentTitle();
            showChatToast({
              title: `# ${displayRoom.name} · ${data.display_name || data.username || 'User'}`,
              body: data.content,
              badge: '#'
            });
          }
        }
      })
    : null;

  let privateSyncPromise = null;
  let lastPrivateSyncAt = 0;
  const syncPrivateInbox = async (force = false) => {
    if (!navigator.onLine || privateSyncPromise) return privateSyncPromise;
    if (!force && Date.now() - lastPrivateSyncAt < 5000) return;
    lastPrivateSyncAt = Date.now();
    privateSyncPromise = (async () => {
      await syncPrivateMessages(profile);
      const conversations = await getPrivateConversations();
      updatePrivateUnreadBadge(conversations.reduce((total, conversation) => total + (conversation.unread || 0), 0));
      window.dispatchEvent(new CustomEvent('voidchat-private-sync'));
    })();
    try {
      await privateSyncPromise;
    } catch (error) {
      console.error('Unable to sync private messages.', error);
      showChatToast({ title: 'Private message sync failed', body: error.message || 'Unable to load private messages.', badge: '@' });
    } finally {
      privateSyncPromise = null;
    }
  };
  const handlePrivateReconnect = () => {
    if (document.visibilityState !== 'hidden') void syncPrivateInbox();
  };

  const privateInbox = await privateInboxChannel(profile, async (payload) => {
    let messagePayload = payload;
    if (payload._databaseEvent) {
      const peerId = payload.sender_id === profile.id ? payload.recipient_id : payload.sender_id;
      const peer = await getProfileById(peerId);
      messagePayload = payload.sender_id === profile.id
        ? { ...payload, recipient: peer }
        : { ...payload, sender: peer };
      await cachePrivateDatabaseMessage(messagePayload, profile);
    } else {
      await savePrivateMessage({
        message_id: payload.message_id,
        conversation_id: privateConversationId(profile.id, payload.sender_id),
        sender_id: payload.sender_id,
        recipient_id: payload.recipient_id,
        recipient_username: payload.sender_username || 'Unknown',
        recipient_handle: payload.sender_username || 'unknown',
        recipient_avatar_url: payload.sender_avatar_url || null,
        content: payload.content,
        reply_to_message_id: payload.reply_to_message_id || null,
        created_at: payload.created_at,
        direction: 'incoming',
        status: 'delivered',
        read: false
      });
    }
    const conversations = await getPrivateConversations();
    updatePrivateUnreadBadge(conversations.reduce((total, conversation) => total + (conversation.unread || 0), 0));
    window.dispatchEvent(new CustomEvent('voidchat-private-message', { detail: messagePayload }));
    if ((!payload._databaseEvent || payload._databaseEvent === 'INSERT') && payload.sender_id !== profile.id && (activeSection !== 'private' || document.hidden)) {
      showChatToast({
        title: `@${messagePayload.sender?.display_name || messagePayload.sender?.username || payload.sender_username || 'Direct Message'}`,
        body: payload.content,
        badge: '@'
      });
    }
  });
  window.addEventListener('online', handlePrivateReconnect);
  window.addEventListener('focus', handlePrivateReconnect);
  document.addEventListener('visibilitychange', handlePrivateReconnect);
  await syncPrivateInbox(true);

  const roomChannels = new Map();
  async function syncRoomSubscriptions() {
    try {
      const rooms = await getMyRooms(profile.id);
      const currentIds = new Set(rooms.map((r) => r.id));
      for (const [id, ch] of roomChannels.entries()) {
        if (!currentIds.has(id)) {
          await ch.release();
          roomChannels.delete(id);
          roomUnreadCounts.delete(id);
        }
      }
      for (const joinedRoom of rooms) {
        if (roomChannels.has(joinedRoom.id)) continue;
        const ch = roomBroadcastChannel(profile, joinedRoom.id, async (payload) => {
          let message = payload;
          if (payload._databaseEvent) {
            const sender = await getProfileById(payload.sender_id);
            message = { ...payload, sender, sender_username: sender?.display_name || sender?.username || 'Unknown' };
          }
          await saveRoomMessage({ ...message, direction: payload.sender_id === profile.id ? 'outgoing' : 'incoming' });
          window.dispatchEvent(new CustomEvent('voidchat-room-message', { detail: { roomId: joinedRoom.id, message } }));
          const isNewMessage = !payload._databaseEvent || payload._databaseEvent === 'INSERT';
          if (isNewMessage && payload.sender_id !== profile.id && (activeRoomId !== joinedRoom.id || document.hidden)) {
            roomUnreadCounts.set(joinedRoom.id, (roomUnreadCounts.get(joinedRoom.id) || 0) + 1);
            updateDocumentTitle();
            window.dispatchEvent(new CustomEvent('voidchat-room-unread', { detail: { counts: Object.fromEntries(roomUnreadCounts) } }));
            showChatToast({
              title: `${joinedRoom.room_name} · ${message.sender_username || 'Member'}`,
              body: message.content,
              badge: '◫'
            });
          }
        });
        roomChannels.set(joinedRoom.id, ch);
        try {
          await ch.ready;
        } catch (error) {
          roomChannels.delete(joinedRoom.id);
          await ch.release();
          throw error;
        }
      }
      updateDocumentTitle();
    } catch (error) {
      console.error('Unable to sync room subscriptions.', error);
      showChatToast({ title: 'Room sync failed', body: error.message || 'Unable to load room messages.', badge: '◫' });
    }
  }
  syncRoomSubscriptions();
  window.addEventListener('voidchat-rooms-changed', syncRoomSubscriptions);

  const presence = createPresence(displayRoom.id || 'global', profile, (users) => {
    const unique = [...new Map(users.map((user) => [user.id, user])).values()];
    latestOnlineUsers = unique;
    window.dispatchEvent(new CustomEvent('voidchat-presence-update', { detail: { users: unique } }));
    root.querySelector('.online-count').textContent = unique.length;
    root.querySelector('.header-count strong').textContent = `${unique.length} online`;
    root.querySelector('.online-users').innerHTML = unique.map((user) =>
      `<li><span class="online-dot"></span><span>${escapeHtml(user.username)}</span></li>`
    ).join('');
    const modal = document.querySelector('.online-modal');
    if (modal) {
      modal.querySelector('h2').textContent = `Online (${unique.length})`;
      modal.querySelector('.online-modal-list').innerHTML = unique.length
        ? unique.map((user) => `<li><span class="online-dot"></span><span>${escapeHtml(user.username)}</span></li>`).join('')
        : '<li class="online-modal-empty">No one else online right now.</li>';
    }
  });

  root.cleanup = async () => {
    document.removeEventListener('click', handleDocumentClick);
    window.removeEventListener('voidchat-private-unread', handlePrivateUnread);
    window.removeEventListener('online', handlePrivateReconnect);
    window.removeEventListener('focus', handlePrivateReconnect);
    document.removeEventListener('visibilitychange', handlePrivateReconnect);
    window.removeEventListener('voidchat-rooms-changed', syncRoomSubscriptions);
    for (const ch of roomChannels.values()) {
      await ch.release();
    }
    roomChannels.clear();
    if (activeSectionCleanup) await activeSectionCleanup();
    await supabase.removeChannel(privateInbox);
    if (realtime) await supabase.removeChannel(realtime);
    if (universalReactionChannel) await supabase.removeChannel(universalReactionChannel);
    await supabase.removeChannel(presence);
  };

  return root;
}

function avatarMarkup(profile) {
  if (profile.avatar_url) return `<img src="${escapeHtml(profile.avatar_url)}" alt="" />`;
  return escapeHtml((profile.display_name || profile.username).slice(0, 1).toUpperCase());
}

function openPublicProfile(user, trigger) {
  const modal = document.createElement('div');
  modal.className = 'profile-modal-backdrop public-profile-backdrop';
  const displayName = user.display_name || user.username;
  const joinedDate = user.created_at ? new Date(user.created_at) : null;
  const joined = joinedDate && !Number.isNaN(joinedDate.getTime())
    ? joinedDate.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
    : 'Unknown';
  const socialLinks = [
    ['Social link 1', user.social_link_1],
    ['Social link 2', user.social_link_2]
  ].map(([label, value]) => ({ label, url: safeProfileUrl(value) })).filter((link) => link.url);

  modal.innerHTML = `
    <section class="profile-modal public-profile-modal" role="dialog" aria-modal="true" aria-labelledby="public-profile-title">
      <header><div><h2 id="public-profile-title">User profile</h2><p>Joined ${escapeHtml(joined)}</p></div><button class="profile-close" type="button" aria-label="Close profile">×</button></header>
      <div class="public-profile-content">
        <div class="public-profile-identity">
          <div class="public-profile-avatar">${user.avatar_url ? `<img src="${escapeHtml(user.avatar_url)}" alt="" />` : escapeHtml(displayName.slice(0, 1).toUpperCase())}</div>
          <div><h3>${escapeHtml(displayName)}</h3><span>@${escapeHtml(user.username)}</span></div>
        </div>
        <p class="public-profile-bio">${user.bio ? escapeHtml(user.bio) : 'This user has not added a bio yet.'}</p>
        ${socialLinks.length ? `<nav class="public-profile-links" aria-label="Social links">${socialLinks.map(({ label, url }) => `<a href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer"><span>${label}</span><strong>${escapeHtml(url.hostname)}</strong></a>`).join('')}</nav>` : ''}
      </div>
    </section>`;

  const close = () => {
    modal.remove();
    document.removeEventListener('keydown', handleKeydown);
    if (trigger.isConnected) trigger.focus({ preventScroll: true });
  };
  const handleKeydown = (event) => {
    if (event.key === 'Escape') close();
  };

  modal.querySelector('.profile-close').addEventListener('click', close);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) close();
  });
  document.addEventListener('keydown', handleKeydown);
  document.body.appendChild(modal);
  modal.querySelector('.profile-close').focus();
}

function safeProfileUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = String(value);
  return element.innerHTML;
}
