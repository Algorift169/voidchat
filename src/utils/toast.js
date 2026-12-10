/**
 * Show a compact Discord-style in-app notification toast.
 */
export function showChatToast({ title, body, badge = '#' }) {
  let container = document.querySelector('.chat-toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'chat-toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }

  const toast = document.createElement('button');
  toast.type = 'button';
  toast.className = 'chat-toast';
  toast.innerHTML = `
    <span class="chat-toast-badge">${escapeHtml(badge)}</span>
    <span class="chat-toast-content">
      <strong>${escapeHtml(title)}</strong>
      <small>${escapeHtml(body)}</small>
    </span>`;

  const remove = () => toast.remove();
  toast.addEventListener('click', remove);
  container.appendChild(toast);

  while (container.children.length > 3) {
    container.firstElementChild?.remove();
  }

  setTimeout(remove, 4000);
}

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = String(value);
  return element.innerHTML;
}
