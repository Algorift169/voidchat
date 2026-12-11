const THEME_STORAGE_KEY = 'voidchat-theme';

export function initializeTheme() {
  const theme = localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  return theme;
}

export function toggleTheme() {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  return theme;
}
