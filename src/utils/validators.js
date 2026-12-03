export function normalizeUsername(username) {
  return username.trim().toLowerCase();
}

export function validateUsername(username) {
  const normalized = normalizeUsername(username);
  if (normalized.length < 3 || normalized.length > 24) {
    return 'Username must be 3–24 characters.';
  }
  if (!/^[a-z0-9_]+$/.test(normalized)) {
    return 'Use only letters, numbers, and underscores.';
  }
  return null;
}

export function validatePassword(password) {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 72) return 'Password must be 72 characters or fewer.';
  return null;
}
