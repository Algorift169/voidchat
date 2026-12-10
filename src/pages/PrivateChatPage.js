import { getPrivateConversations, getPrivateMessages, deletePrivateConversation, markPrivateConversationRead, updatePrivateMessageStatus, updatePrivateMessage, deletePrivateMessage, privateConversationId, syncPrivateMessages } from '../services/privateChatService.js';
import { conversationChannel, sendPrivateMessage } from '../services/privateRealtimeService.js';
import { supabase } from '../lib/supabaseClient.js';
import { formatMessageTime } from '../utils/formatDate.js';
import { positionFloatingMenu } from '../utils/floatingMenu.js';

export async function PrivateChatPage({ profile, initialRecipient = null, onUnreadChange = null }) {
  const root = document.createElement('section');
  root.className = 'private-chat-page';
  root.innerHTML = `<aside class="private-conversation-list"><header><h1>Private Chat</h1></header><div class="private-conversations"></div></aside>`;

  let active = null;
  let channelSetup = null;
  let renderActiveMessages = null;
  const list = root.querySelector('.private-conversations');

  function showEmptyState() {
    if (root.querySelector('.private-empty')) return;
    const empty = document.createElement('div');
    empty.className = 'private-empty';
    empty.innerHTML = '<h2>Select a conversation</h2><p>Open someone from Universal Chat to start a direct message.</p>';
    root.appendChild(empty);
  }
  showEmptyState();

  async function refreshConversations() {
    const conversations = await getPrivateConversations();
    const unreadTotal = conversations.reduce((total, conversation) => total + (conversation.unread || 0), 0);
    onUnreadChange?.(unreadTotal);
    if (!conversations.length) {
      list.innerHTML = '<div class="private-empty-list">No conversations yet</div>';
      return;
    }
    list.innerHTML = conversations.map((conversation) => `
      <div class="private-conversation" data-id="${escapeHtml(conversation.conversation_id)}">
        <button class="private-open"><span class="private-avatar">${escapeHtml((conversation.recipient_username || '?').slice(0, 1).toUpperCase())}</span><span><strong>${escapeHtml(conversation.recipient_username || 'Unknown')}</strong><small>${escapeHtml(conversation.last_message || '')}</small></span>${conversation.unread ? `<b>${conversation.unread}</b>` : ''}</button>
        <button class="private-delete" title="Delete conversation" aria-label="Delete conversation">×</button>
      </div>`).join('');

    list.querySelectorAll('.private-delete').forEach((button) => button.addEventListener('click', async (event) => {
      event.stopPropagation();
      const item = button.closest('.private-conversation');
      if (!window.confirm('Delete this conversation and all locally stored messages?')) return;
      await deletePrivateConversation(item.dataset.id);
      if (active?.conversationId === item.dataset.id) {
        if (channelSetup) await supabase.removeChannel(channelSetup.channel);
        channelSetup = null;
        root.querySelector('.private-chat-window')?.remove();
        active = null;
        root.classList.remove('has-active-chat');
        showEmptyState();
      }
      await refreshConversations();
    }));

    list.querySelectorAll('.private-open').forEach((button) => button.addEventListener('click', () => openConversation(conversations.find((conversation) => conversation.conversation_id === button.closest('.private-conversation').dataset.id))));
  }

  async function openConversation(conversation) {
    if (active?.conversationId === conversation.conversation_id) return;
    if (channelSetup) await supabase.removeChannel(channelSetup.channel);
    root.querySelector('.private-chat-window')?.remove();
    await syncPrivateMessages(profile);
    await markPrivateConversationRead(conversation.conversation_id, conversation.recipient_id);
    await refreshConversations();

    const recipient = { id: conversation.recipient_id, username: conversation.recipient_username, avatar_url: conversation.recipient_avatar_url };
    active = { conversationId: conversation.conversation_id, recipient };

    const windowElement = document.createElement('section');
    windowElement.className = 'private-chat-window';
    windowElement.innerHTML = `<header><button class="private-back" type="button" aria-label="Back to conversations">←</button><div class="private-chat-title"><h1>${escapeHtml(recipient.username)}</h1><p>Synced across devices</p></div><button class="private-chat-menu" aria-label="Chat menu">⋯</button></header><div class="private-message-scroll"><div class="private-messages"></div></div><form class="private-composer"><textarea name="content" maxlength="2000" rows="1" placeholder="Private message"></textarea><button type="submit">Send</button></form>`;
    root.querySelector('.private-empty')?.remove();
    root.classList.add('has-active-chat');
    root.appendChild(windowElement);

    windowElement.querySelector('.private-back').addEventListener('click', async () => {
      if (channelSetup) await supabase.removeChannel(channelSetup.channel);
      channelSetup = null;
      renderActiveMessages = null;
      windowElement.remove();
      active = null;
      root.classList.remove('has-active-chat');
      showEmptyState();
    });

    const messagesEl = windowElement.querySelector('.private-messages');
    const scroll = windowElement.querySelector('.private-message-scroll');
    const form = windowElement.querySelector('.private-composer');

    async function renderMessages() {
      const messages = await getPrivateMessages(conversation.conversationId || conversation.conversation_id);
      messagesEl.innerHTML = messages.map((message) => `<article class="private-message ${message.direction}" data-message-id="${escapeHtml(message.message_id)}"><p>${escapeHtml(message.deleted ? 'Unsent message' : message.content)}${message.edited_at ? ' <small>(edited)</small>' : ''}</p><time>${formatMessageTime(message.created_at)} · ${escapeHtml(message.status || 'sent')}</time>${message.direction === 'outgoing' && !message.deleted ? '<button class="private-message-menu" aria-label="Message actions">⋯</button>' : ''}</article>`).join('');
      messagesEl.querySelectorAll('.private-message-menu').forEach((button) => {
        const article = button.closest('.private-message');
        const message = messages.find((item) => item.message_id === article.dataset.messageId);
        button.addEventListener('click', (event) => openPrivateMessageMenu(message, event.currentTarget));
      });
      scroll.scrollTop = scroll.scrollHeight;
    }
    renderActiveMessages = renderMessages;

    async function openPrivateMessageMenu(message, trigger) {
      document.querySelector('.chat-context-menu')?.remove();
      const menu = document.createElement('div');
      menu.className = 'chat-context-menu';
      menu.innerHTML = '<button data-action="edit">Edit</button><button data-action="unsend">Unsend</button><button data-action="delete">Delete locally</button>';
      positionFloatingMenu(menu, trigger);
      menu.querySelector('[data-action="edit"]').addEventListener('click', async () => {
        const edited = prompt('Edit private message', message.content);
        if (edited?.trim()) await updatePrivateMessage(message.message_id, { content: edited.trim() });
        await renderMessages();
        menu.remove();
      });
      menu.querySelector('[data-action="unsend"]').addEventListener('click', async () => {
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

    windowElement.querySelector('.private-chat-menu').addEventListener('click', (event) => {
      document.querySelector('.chat-context-menu')?.remove();
      const menu = document.createElement('div');
      menu.className = 'chat-context-menu';
      menu.innerHTML = '<button data-action="delete">Delete chat locally</button>';
      positionFloatingMenu(menu, event.currentTarget);
      menu.querySelector('[data-action="delete"]').addEventListener('click', async () => {
        if (confirm('Delete this private chat locally?')) {
          if (channelSetup) await supabase.removeChannel(channelSetup.channel);
          channelSetup = null;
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
        recipient_id: payload.sender_id,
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
        await sendPrivateMessage(profile, recipient, content);
        form.reset();
        form.content.style.height = 'auto';
        await renderMessages();
        await refreshConversations();
      } catch (error) {
        window.alert(error.message || 'Unable to send private message.');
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
    if (channelSetup) await supabase.removeChannel(channelSetup.channel);
  };
  await refreshConversations();
  if (initialRecipient) {
    await openConversation({
      conversation_id: privateConversationId(profile.id, initialRecipient.id),
      recipient_id: initialRecipient.id,
      recipient_username: initialRecipient.display_name || initialRecipient.username,
      recipient_avatar_url: initialRecipient.avatar_url || null,
      last_message: '',
      unread: 0
    });
  }
  return root;
}

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = String(value);
  return element.innerHTML;
}
