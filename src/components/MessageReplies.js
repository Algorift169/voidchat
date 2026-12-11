export function createReplyComposer(container) {
  const preview = document.createElement('div');
  preview.className = 'reply-composer-preview';
  preview.hidden = true;
  const details = document.createElement('div');
  details.className = 'reply-composer-details';
  const author = document.createElement('strong');
  const content = document.createElement('span');
  details.append(author, content);
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'reply-composer-cancel';
  cancel.setAttribute('aria-label', 'Cancel reply');
  cancel.textContent = '×';
  preview.append(details, cancel);
  container.prepend(preview);

  let target = null;
  cancel.addEventListener('click', clear);

  function clear() {
    target = null;
    preview.hidden = true;
  }

  return {
    set(message, authorName) {
      target = message;
      author.textContent = `Replying to ${authorName || 'Unknown'}`;
      content.textContent = replyContent(message);
      preview.hidden = false;
    },
    clear,
    get messageId() {
      return target?.message_id || target?.id || null;
    }
  };
}

export function createMessageReplyQuote({ messageId, authorName, content, unavailable = false, onClick }) {
  const quote = document.createElement('button');
  quote.type = 'button';
  quote.className = 'message-reply-preview';
  quote.dataset.replyId = messageId;
  quote.disabled = unavailable;
  const author = document.createElement('strong');
  author.textContent = unavailable ? 'Original message unavailable' : (authorName || 'Unknown');
  const excerpt = document.createElement('span');
  excerpt.textContent = unavailable ? 'This message is not available on this device.' : content;
  quote.append(author, excerpt);
  if (!unavailable) quote.addEventListener('click', onClick);
  return quote;
}

export function replyContent(message) {
  return message.is_deleted || message.deleted
    ? 'This message was deleted.'
    : (message.content || '');
}
