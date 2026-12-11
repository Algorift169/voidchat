import { initializeTheme, toggleTheme } from '../services/themeService.js';

export function createThemeToggle({ compact = false, floating = false } = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `theme-toggle${compact ? ' theme-toggle-compact' : ''}${floating ? ' theme-toggle-floating' : ''}`;
  const icon = document.createElement('span');
  icon.className = 'theme-toggle-icon';
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'theme-toggle-label';
  button.append(icon, label);

  function update(theme = initializeTheme()) {
    const targetTheme = theme === 'dark' ? 'light' : 'dark';
    const targetLabel = targetTheme === 'light' ? 'Light mode' : 'Dark mode';
    icon.textContent = targetTheme === 'light' ? '☼' : '☾';
    label.textContent = targetLabel;
    button.setAttribute('aria-label', `Switch to ${targetLabel.toLowerCase()}`);
    button.title = `Switch to ${targetLabel.toLowerCase()}`;
  }

  button.addEventListener('click', () => update(toggleTheme()));
  update();
  return button;
}
