import { REACTION_EMOJIS } from '../services/messageReactionService.js';

const COMPOSER_EMOJIS = [...REACTION_EMOJIS, '😊', '🙂', '🙌', '✨', '🎉'];

export function attachComposerEmojiPicker(button, textarea) {
  const picker = document.createElement('div');
  picker.className = 'composer-emoji-picker';
  picker.hidden = true;
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Insert emoji');
  for (const emoji of COMPOSER_EMOJIS) {
    const option = document.createElement('button');
    option.type = 'button';
    option.textContent = emoji;
    option.setAttribute('aria-label', `Insert ${emoji}`);
    option.addEventListener('click', () => {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      textarea.setRangeText(emoji, start, end, 'end');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.focus();
      picker.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    });
    picker.append(option);
  }
  button.parentElement.append(picker);
  button.addEventListener('click', () => {
    picker.hidden = !picker.hidden;
    button.setAttribute('aria-expanded', String(!picker.hidden));
  });
  return () => picker.remove();
}
