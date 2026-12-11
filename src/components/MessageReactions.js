import { getMessageReactions, REACTION_EMOJIS, toggleMessageReaction } from '../services/messageReactionService.js';

export function createMessageReactions({ type, message, profile, onError }) {
  if (typeof onError !== 'function') throw new Error('Message reactions require an error handler.');
  const root = document.createElement('div');
  root.className = 'message-reaction-controls';
  const picker = document.createElement('div');
  picker.className = 'reaction-picker';
  picker.hidden = true;
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Choose a reaction');

  const addButton = document.createElement('button');
  addButton.className = 'reaction-add';
  addButton.type = 'button';
  addButton.textContent = '+';
  addButton.setAttribute('aria-label', 'React to message');
  addButton.setAttribute('aria-expanded', 'false');
  addButton.title = 'React';
  addButton.addEventListener('click', () => {
    picker.hidden = !picker.hidden;
    addButton.setAttribute('aria-expanded', String(!picker.hidden));
  });

  for (const emoji of REACTION_EMOJIS) {
    const option = document.createElement('button');
    option.type = 'button';
    option.textContent = emoji;
    option.setAttribute('aria-label', `React ${emoji}`);
    option.addEventListener('click', async () => {
      try {
        await toggleMessageReaction(type, message, profile.id, emoji);
        picker.hidden = true;
        addButton.setAttribute('aria-expanded', 'false');
        await refresh();
      } catch (error) {
        onError(error);
      }
    });
    picker.append(option);
  }

  const reactions = document.createElement('div');
  reactions.className = 'message-reaction-list';
  root.append(reactions, addButton, picker);

  async function refresh() {
    const grouped = await getMessageReactions(type, [message.message_id], profile.id);
    reactions.replaceChildren();
    for (const reaction of grouped.get(message.message_id)?.values() || []) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `message-reaction${reaction.selected ? ' is-selected' : ''}`;
      chip.textContent = `${reaction.emoji} ${reaction.count}`;
      chip.setAttribute('aria-pressed', String(reaction.selected));
      chip.setAttribute('aria-label', `${reaction.count} ${reaction.emoji} reactions${reaction.selected ? ', yours' : ''}`);
      chip.addEventListener('click', async () => {
        try {
          await toggleMessageReaction(type, message, profile.id, reaction.emoji);
          await refresh();
        } catch (error) {
          onError(error);
        }
      });
      reactions.append(chip);
    }
  }

  return { element: root, refresh };
}
