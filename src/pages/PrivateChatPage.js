import { getPrivateConversations, getPrivateMessages, deletePrivateConversation, markPrivateConversationRead, updatePrivateMessageStatus, updatePrivateMessage, deletePrivateMessage, privateConversationId, syncPrivateMessages } from '../services/privateChatService.js';
import { conversationChannel, sendPrivateMessage } from '../services/privateRealtimeService.js';
import { supabase } from '../lib/supabaseClient.js';
import { formatDay, formatMessageTime, formatRelativeTime } from '../utils/formatDate.js';
import { positionFloatingMenu } from '../utils/floatingMenu.js';
import { createMessageReactions } from '../components/MessageReactions.js';
import { subscribeToMessageReactions } from '../services/messageReactionService.js';
import { attachComposerEmojiPicker } from '../components/ComposerEmojiPicker.js';
import { createMessageReplyQuote, createReplyComposer, replyContent } from '../components/MessageReplies.js';

export async function PrivateChatPage({ profile, initialRecipient = null, onUnreadChange = null, onlineUsers = [] }) {
  const root = document.createElement('section');
  root.className = 'private-chat-page';
  root.innerHTML = `<aside class="private-conversation-list"><header><h1>Private Chat</h1></header><label class="private-conversation-search"><input type="search" aria-label="Search conversations" placeholder="Search conversations" /></label><div class="private-conversations"></div></aside>`;

  let active = null;
  let channelSetup = null;
  let reactionChannel = null;
  let renderActiveMessages = null;
  let activeReactionControllers = new Map();
  let conversationsCache = [];
  let conversationFilter = '';
  let onlineUserIds = new Set(onlineUsers.map((user) => user.id));
  const list = root.querySelector('.private-conversations');
  const conversationSearch = root.querySelector('.private-conversation-search input');

  function showEmptyState() {
    if (root.querySelector('.private-empty')) return;
    const empty = document.createElement('div');
    empty.className = 'private-empty';
    empty.innerHTML = '<h2>Select a conversation</h2><p>Open someone from Universal Chat to start a direct message.</p>';
    root.appendChild(empty);
  }
  conversationSearch.addEventListener('input', () => {
    conversationFilter = conversationSearch.value;
    refreshConversations();
  });
  const handlePresenceUpdate = (event) => {
    onlineUserIds = new Set((event.detail.users || []).map((user) => user.id));
    refreshConversations();
    if (active) updateConversationPresence();
  };
  window.addEventListener('voidchat-presence-update', handlePresenceUpdate);

  function updateConversationPresence() {
    if (!active) return;
    const online = onlineUserIds.has(active.recipient.id);
    const status = root.querySelector('.private-chat-title .presence-indicator');
    if (!status) return;
    status.classList.toggle('is-online', online);
    status.textContent = online ? 'Online' : 'Offline';
  }
  showEmptyState();

  async function refreshConversations() {
    conversationsCache = await getPrivateConversations();
    const unreadTotal = conversationsCache.reduce((total, conversation) => total + (conversation.unread || 0), 0);
    onUnreadChange?.(unreadTotal);
    const normalizedFilter = conversationFilter.trim().toLocaleLowerCase();
    const conversations = conversationsCache.filter((conversation) =>
      `${conversation.recipient_username || ''} ${conversation.last_message || ''}`.toLocaleLowerCase().includes(normalizedFilter)
    );
    if (!conversationsCache.length) {
      list.innerHTML = '<div class="private-empty-list">No conversations yet</div>';
      return;
    }
    if (!conversations.length) {
      list.innerHTML = '<div class="private-empty-list">No matching conversations</div>';
      return;
    }
    list.innerHTML = conversations.map((conversation) => `
      <div class="private-conversation${active?.conversationId === conversation.conversation_id ? ' is-active' : ''}" data-id="${escapeHtml(conversation.conversation_id)}">
        <button class="private-open" aria-current="${active?.conversationId === conversation.conversation_id ? 'true' : 'false'}"><span class="private-list-avatar${onlineUserIds.has(conversation.recipient_id) ? ' is-online' : ''}">${conversation.recipient_avatar_url ? `<img src="${escapeHtml(conversation.recipient_avatar_url)}" alt="" />` : escapeHtml((conversation.recipient_username || '?').slice(0, 1).toUpperCase())}</span><span><strong>${escapeHtml(conversation.recipient_username || 'Unknown')}</strong><small>@${escapeHtml(conversation.recipient_handle || conversation.recipient_username || 'unknown')}</small><span class="private-last-message">${escapeHtml(conversation.last_message || '')}</span></span>${conversation.unread ? `<b>${conversation.unread}</b>` : `<time>${escapeHtml(formatRelativeTime(conversation.last_message_at))}</time>`}</button>
        <button class="private-delete" title="Delete conversation" aria-label="Delete conversation">×</button>
      </div>`).join('');

    list.querySelectorAll('.private-delete').forEach((button) => button.addEventListener('click', async (event) => {
      event.stopPropagation();
      const item = button.closest('.private-conversation');
      if (!window.confirm('Delete this conversation and all locally stored messages?')) return;
      await deletePrivateConversation(item.dataset.id);
      if (active?.conversationId === item.dataset.id) {
        if (channelSetup) await supabase.removeChannel(channelSetup.channel);
        if (reactionChannel) await supabase.removeChannel(reactionChannel);
        reactionChannel = null;
        reactionChannel = null;
        channelSetup = null;
        root.querySelector('.private-chat-window')?.remove();
        active = null;
        root.classList.remove('has-active-chat');
        showEmptyState();
      }
      await refreshConversations();
    }));

    list.querySelectorAll('.private-open').forEach((button) => button.addEventListener('click', async () => {
      const conversation = conversations.find((item) => item.conversation_id === button.closest('.private-conversation').dataset.id);
      if (!conversation) return;
      try {
        await openConversation(conversation);
      } catch (error) {
        window.alert(error.message || 'Unable to open private chat.');
      }
    }));
  }

  async function openConversation(conversation) {
    if (active?.conversationId === conversation.conversation_id) return;
    if (channelSetup) await supabase.removeChannel(channelSetup.channel);
    root.querySelector('.private-chat-window')?.remove();
    await syncPrivateMessages(profile);
    await markPrivateConversationRead(conversation.conversation_id, conversation.recipient_id);
    await refreshConversations();

    const recipient = { id: conversation.recipient_id, username: conversation.recipient_username, handle: conversation.recipient_handle, avatar_url: conversation.recipient_avatar_url };
    active = { conversationId: conversation.conversation_id, recipient };
    await refreshConversations();

    const windowElement = document.createElement('section');
    windowElement.className = 'private-chat-window';
    windowElement.innerHTML = `<header><button class="private-back" type="button" aria-label="Back to conversations">←</button><span class="private-header-avatar">${recipient.avatar_url ? `<img src="${escapeHtml(recipient.avatar_url)}" alt="" />` : escapeHtml((recipient.username || '?').slice(0, 1).toUpperCase())}</span><div class="private-chat-title"><h1>${escapeHtml(recipient.username)}</h1><p><span class="presence-indicator${onlineUserIds.has(recipient.id) ? ' is-online' : ''}">${onlineUserIds.has(recipient.id) ? 'Online' : 'Offline'}</span><small>@${escapeHtml(recipient.handle || recipient.username)}</small></p></div><label class="private-message-search" hidden><input type="search" aria-label="Search this conversation" placeholder="Search messages" /></label><button class="private-search-toggle" type="button" aria-label="Search conversation" title="Search conversation">⌕</button><button class="private-chat-menu" aria-label="Chat menu">⋯</button></header><div class="private-message-scroll"><div class="private-messages" aria-live="polite"></div></div><form class="private-composer"><button class="emoji-trigger" type="button" aria-label="Insert emoji" aria-expanded="false" title="Insert emoji">☺</button><textarea name="content" maxlength="2000" rows="1" placeholder="Message ${escapeHtml(recipient.username)}" aria-label="Message"></textarea><button type="submit" disabled>Send</button></form>`;
    root.querySelector('.private-empty')?.remove();
    root.classList.add('has-active-chat');
    root.appendChild(windowElement);

    windowElement.querySelector('.private-back').addEventListener('click', async () => {
      if (channelSetup) await supabase.removeChannel(channelSetup.channel);
      if (reactionChannel) await supabase.removeChannel(reactionChannel);
      channelSetup = null;
      reactionChannel = null;
      renderActiveMessages = null;
      windowElement.remove();
      active = null;
      root.classList.remove('has-active-chat');
      showEmptyState();
    });

    const messagesEl = windowElement.querySelector('.private-messages');
    const scroll = windowElement.querySelector('.private-message-scroll');
    const form = windowElement.querySelector('.private-composer');
    const replyComposer = createReplyComposer(form);
    attachComposerEmojiPicker(form.querySelector('.emoji-trigger'), form.content);

    const messageSearch = windowElement.querySelector('.private-message-search');
    const messageSearchInput = messageSearch.querySelector('input');
    async function renderMessages() {
      const previousBottomGap = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight;
      const query = messageSearchInput.value.trim().toLocaleLowerCase();
      const allMessages = await getPrivateMessages(conversation.conversation_id);
      const messageMap = new Map(allMessages.map((message) => [message.message_id, message]));
      const messages = allMessages
        .filter((message) => !query || message.content.toLocaleLowerCase().includes(query));
      const fragment = document.createDocumentFragment();
      const reactionControllers = new Map();
      let previousDay = '';
      let previousMessage = null;
      for (const message of messages) {
        const day = formatDay(message.created_at);
        if (day !== previousDay) {
          const separator = document.createElement('div');
          separator.className = 'private-date-separator';
          separator.textContent = dayLabel(message.created_at);
          fragment.append(separator);
          previousDay = day;
        }
        const grouped = previousMessage?.direction === message.direction
          && (new Date(message.created_at) - new Date(previousMessage.created_at)) < 300_000;
        const article = document.createElement('article');
        article.className = `private-message ${message.direction}${grouped ? ' is-grouped' : ''}`;
        article.dataset.messageId = message.message_id;
        article.innerHTML = `<div class="private-message-reply-slot"></div><p>${escapeHtml(message.deleted ? 'Unsent message' : message.content)}${message.edited_at ? ' <small>(edited)</small>' : ''}</p><time>${formatMessageTime(message.created_at)} · ${escapeHtml(message.status || 'sent')}</time><button class="private-message-menu" aria-label="Message actions">⋯</button>`;
        if (message.reply_to_message_id) {
          const parent = messageMap.get(message.reply_to_message_id);
          const parentAuthor = parent?.sender_id === profile.id
            ? (profile.display_name || profile.username)
            : parent?.recipient_username;
          article.querySelector('.private-message-reply-slot').append(createMessageReplyQuote({
            messageId: message.reply_to_message_id,
            authorName: parentAuthor,
            content: parent ? replyContent(parent) : '',
            unavailable: !parent,
            onClick: async () => {
              if (messageSearchInput.value) {
                messageSearchInput.value = '';
                await renderMessages();
              }
              const target = messagesEl.querySelector(`[data-message-id="${CSS.escape(message.reply_to_message_id)}"]`);
              target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              target?.classList.add('message-highlight');
              window.setTimeout(() => target?.classList.remove('message-highlight'), 1400);
            }
          }));
        }
        if (!message.deleted) {
          const reactions = createMessageReactions({
            type: 'private',
            message,
            profile,
            onError: (error) => window.alert(error.message || 'Unable to update reaction.')
          });
          reactionControllers.set(message.message_id, reactions);
          article.append(reactions.element);
          reactions.refresh().catch((error) => window.alert(error.message || 'Unable to load private message reactions.'));
        }
        fragment.append(article);
        previousMessage = message;
      }
      messagesEl.replaceChildren(fragment);
      activeReactionControllers = reactionControllers;
      if (previousBottomGap < 120) scroll.scrollTop = scroll.scrollHeight;
      messagesEl.querySelectorAll('.private-message-menu').forEach((button) => {
        const article = button.closest('.private-message');
        const message = messages.find((item) => item.message_id === article.dataset.messageId);
        button.addEventListener('click', (event) => openPrivateMessageMenu(message, event.currentTarget));
      });
    }
    renderActiveMessages = renderMessages;

    async function openPrivateMessageMenu(message, trigger) {
      document.querySelector('.chat-context-menu')?.remove();
      const menu = document.createElement('div');
      menu.className = 'chat-context-menu';
      menu.innerHTML = `<button data-action="reply">Reply</button><button data-action="copy">Copy text</button>${message.sender_id === profile.id && !message.deleted ? '<button data-action="edit">Edit</button><button data-action="unsend">Unsend</button>' : ''}<button data-action="delete">Delete locally</button>`;
      positionFloatingMenu(menu, trigger);
      menu.querySelector('[data-action="reply"]').addEventListener('click', () => {
        const authorName = message.sender_id === profile.id
          ? (profile.display_name || profile.username)
          : message.recipient_username;
        replyComposer.set(message, authorName);
        form.content.focus();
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
        const edited = prompt('Edit private message', message.content);
        if (edited?.trim()) await updatePrivateMessage(message.message_id, { content: edited.trim() });
        await renderMessages();
        menu.remove();
      });
      menu.querySelector('[data-action="unsend"]')?.addEventListener('click', async () => {
        if (!confirm('Unsend this private message?')) return;
        await updatePrivateMessage(message.message_id, { deleted:true, content:'' });
        await renderMessages();
        menu.remove();
      });
      menu.querySelector('[data-action="delete"]').addEventListener('click', async () => {
        if (!confirm('Delete this message locally?')) return;
        await deletePrivateMessage(message.message_id);
        await renderMessages();
        menu.remove();
      });
    }

    await renderMessages();
    windowElement.querySelector('.private-search-toggle').addEventListener('click', () => {
      messageSearch.hidden = !messageSearch.hidden;
      if (!messageSearch.hidden) messageSearchInput.focus();
      else {
        messageSearchInput.value = '';
        renderMessages();
      }
    });
    messageSearchInput.addEventListener('input', renderMessages);

    windowElement.querySelector('.private-chat-menu').addEventListener('click', (event) => {
      document.querySelector('.chat-context-menu')?.remove();
      const menu = document.createElement('div');
      menu.className = 'chat-context-menu';
      menu.innerHTML = '<button data-action="delete">Delete chat locally</button>';
      positionFloatingMenu(menu, event.currentTarget);
      menu.querySelector('[data-action="delete"]').addEventListener('click', async () => {
        if (confirm('Delete this private chat locally?')) {
          if (channelSetup) await supabase.removeChannel(channelSetup.channel);
          if (reactionChannel) await supabase.removeChannel(reactionChannel);
          channelSetup = null;
          reactionChannel = null;
          await deletePrivateConversation(conversation.conversation_id);
          windowElement.remove();
          active = null;
          root.classList.remove('has-active-chat');
          showEmptyState();
          await refreshConversations();
        }
        menu.remove();
      });
    });

    channelSetup = await conversationChannel(profile, recipient, async (payload) => {
      await savePrivateMessage({
        message_id: payload.message_id,
        conversation_id: privateConversationId(profile.id, payload.sender_id),
        sender_id: payload.sender_id,
        recipient_id: payload.recipient_id,
        reply_to_message_id: payload.reply_to_message_id || null,
        recipient_username: payload.sender_username || 'Unknown',
        recipient_avatar_url: payload.sender_avatar_url || null,
        content: payload.content,
        created_at: payload.created_at,
        direction: 'incoming',
        status: 'delivered',
        read: active?.conversationId === privateConversationId(profile.id, payload.sender_id)
      });
      const incomingConversationId = privateConversationId(profile.id, payload.sender_id);
      if (active?.conversationId === incomingConversationId && windowElement.isConnected) {
        await renderMessages();
      }
      if (active?.conversationId === incomingConversationId) {
        await markPrivateConversationRead(active.conversationId, payload.sender_id);
      }
      await refreshConversations();
      channelSetup.channel.send({ type:'broadcast', event:'delivered', payload:{ message_id:payload.message_id, sender_id:payload.sender_id, recipient_id:payload.recipient_id } });
    }, async (payload) => {
      await updatePrivateMessageStatus(payload.message_id, 'delivered');
      await renderMessages();
    });
    reactionChannel = await subscribeToMessageReactions('private', profile, async (messageId) => {
      await activeReactionControllers.get(messageId)?.refresh();
    });

    form.content.addEventListener('input', () => {
      form.content.style.height = 'auto';
      form.content.style.height = `${Math.min(form.content.scrollHeight, 120)}px`;
      form.querySelector('button[type="submit"]').disabled = !form.content.value.trim();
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
      const sendButton = form.querySelector('button[type="submit"]');
      sendButton.disabled = true;
      sendButton.textContent = 'Sending…';
      try {
        await sendPrivateMessage(profile, recipient, content, replyComposer.messageId);
        form.reset();
        replyComposer.clear();
        form.content.style.height = 'auto';
        await renderMessages();
        await refreshConversations();
      } catch (error) {
        window.alert(error.message || 'Unable to send private message.');
      } finally {
        sendButton.textContent = 'Send';
        sendButton.disabled = !form.content.value.trim();
      }
    });
  }

  const handleIncomingPrivateMessage = async (event) => {
    const payload = event.detail;
    const peerId = payload?.sender_id === profile.id ? payload.recipient_id : payload?.sender_id;
    if (payload && active?.conversationId === privateConversationId(profile.id, peerId)) {
      if (payload.sender_id !== profile.id) {
        await markPrivateConversationRead(active.conversationId, peerId);
      }
      if (renderActiveMessages) await renderActiveMessages();
    }
    await refreshConversations();
  };
  const handlePrivateSync = async () => {
    if (active) await markPrivateConversationRead(active.conversationId, active.recipient.id);
    await refreshConversations();
    if (renderActiveMessages) await renderActiveMessages();
  };
  window.addEventListener('voidchat-private-message', handleIncomingPrivateMessage);
  window.addEventListener('voidchat-private-sync', handlePrivateSync);

  root.cleanup = async () => {
    window.removeEventListener('voidchat-private-message', handleIncomingPrivateMessage);
    window.removeEventListener('voidchat-private-sync', handlePrivateSync);
    window.removeEventListener('voidchat-presence-update', handlePresenceUpdate);
    if (channelSetup) await supabase.removeChannel(channelSetup.channel);
    if (reactionChannel) await supabase.removeChannel(reactionChannel);
  };
  await refreshConversations();
  if (initialRecipient) {
    await openConversation({
      conversation_id: privateConversationId(profile.id, initialRecipient.id),
      recipient_id: initialRecipient.id,
      recipient_username: initialRecipient.display_name || initialRecipient.username,
      recipient_handle: initialRecipient.username,
      recipient_avatar_url: initialRecipient.avatar_url || null,
      last_message: '',
      unread: 0
    });
  }
  return root;
}

function dayLabel(value) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return formatDay(value);
}

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = String(value);
  return element.innerHTML;
}
